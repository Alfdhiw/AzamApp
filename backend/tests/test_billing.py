"""Offline regression tests: fake Play and Mongo, no real purchases or external writes."""
from __future__ import annotations

import asyncio
import base64
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import billing

NOW = datetime(2026, 10, 5, 5, 0, tzinfo=timezone.utc)


def test_entitlement_contract_defaults_do_not_grant_access():
    value = billing.ProEntitlement(**billing.empty_entitlement(NOW))
    assert not value.active and value.source == 'none' and value.offline_proof is None
    assert 'purchase_token' not in value.model_dump()


def purchase(state='ACTIVE', plan='monthly', expiry=None, trial=False):
    return {'subscriptionState': f'SUBSCRIPTION_STATE_{state}',
            'acknowledgementState': 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
            'externalAccountIdentifiers': {'obfuscatedExternalAccountId': billing.account_id('alice')},
            'lineItems': [{'productId': 'azam_pro', 'expiryTime': (expiry or NOW + timedelta(days=30)).isoformat(),
                           'autoRenewingPlan': {'autoRenewEnabled': state != 'CANCELED'},
                           'offerDetails': {'basePlanId': plan}, 'offerPhase': {'freeTrial' if trial else 'basePrice': {}}}]}


def matches(row, query):
    for key, expected in query.items():
        if key == '$or':
            if not any(matches(row, part) for part in expected):
                return False
        elif isinstance(expected, dict):
            for operation, value in expected.items():
                actual = row.get(key)
                if operation == '$exists' and (key in row) != value:
                    return False
                if operation == '$in' and actual not in value:
                    return False
                if operation == '$lt' and (actual is None or actual >= value):
                    return False
                if operation == '$lte' and (actual is None or actual > value):
                    return False
        elif row.get(key) != expected:
            return False
    return True


class Cursor:
    def __init__(self, rows):
        self.rows = deepcopy(rows)

    def sort(self, key, direction=None):
        for field, order in reversed(key if isinstance(key, list) else [(key, direction)]):
            self.rows.sort(key=lambda row: (row.get(field) is not None, row.get(field)), reverse=order == -1)
        return self

    async def to_list(self, limit):
        return self.rows[:limit]


class Collection:
    def __init__(self, rows=()):
        self.rows = deepcopy(list(rows))

    async def find_one(self, query, *args):
        return next((deepcopy(row) for row in self.rows if matches(row, query)), None)

    def find(self, query):
        return Cursor([row for row in self.rows if matches(row, query)])

    async def update_one(self, query, update, upsert=False):
        row = next((row for row in self.rows if matches(row, query)), None)
        exists = row is not None
        if row is None and upsert:
            if 'token_hash' in query and any(value.get('token_hash') == query['token_hash'] for value in self.rows):
                raise DuplicateKeyError('duplicate token hash')
            row = {key: value for key, value in query.items() if not key.startswith('$') and not isinstance(value, dict)}
            row.update(update.get('$setOnInsert', {}))
            self.rows.append(row)
        if row is not None:
            row.update(deepcopy(update.get('$set', {})))
            for key in update.get('$unset', {}):
                row.pop(key, None)
        return SimpleNamespace(matched_count=int(exists))

    async def find_one_and_update(self, query, update, **kwargs):
        await self.update_one(query, update, kwargs.get('upsert', False))
        return await self.find_one({'token_hash': query['token_hash']})


@pytest.fixture
def service(monkeypatch):
    monkeypatch.setattr(billing, 'utcnow', lambda: NOW)
    monkeypatch.setenv('PLAY_BILLING_ENABLED', 'true')
    monkeypatch.setenv('PLAY_ACCOUNT_HMAC_KEY', 'test-only-secret-' * 4)
    monkeypatch.setenv('PLAY_TOKEN_ENCRYPTION_KEY', Fernet.generate_key().decode())
    monkeypatch.setenv('PLAY_SERVICE_ACCOUNT_JSON', '{}')
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    monkeypatch.setenv('PRO_OFFLINE_PRIVATE_KEY', key.private_bytes(serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode())
    db = SimpleNamespace(users=Collection([{'user_id': 'alice', 'guest': False, 'play_account_id': billing.account_id('alice')},
                                          {'user_id': 'bob', 'guest': False, 'play_account_id': billing.account_id('bob')}]),
                         settings=Collection(), play_subscriptions=Collection(), play_events=Collection())
    result = billing.BillingService(db, None)
    result.play = SimpleNamespace(get=AsyncMock(return_value=purchase()), acknowledge=AsyncMock())
    return result


@pytest.mark.parametrize('state,active', [('ACTIVE', True), ('IN_GRACE_PERIOD', True), ('CANCELED', True),
    ('PENDING', False), ('PENDING_PURCHASE_CANCELED', False), ('ON_HOLD', False), ('PAUSED', False), ('EXPIRED', False)])
def test_access_follows_google_state(service, state, active):
    assert billing.subscription_fields(purchase(state), NOW)['active'] is active


def test_expired_or_invalid_date_never_grants(service):
    assert not billing.subscription_fields(purchase(expiry=NOW), NOW)['active']
    value = purchase()
    value['lineItems'][0]['expiryTime'] = 'invalid'
    assert not billing.subscription_fields(value, NOW)['active']


@pytest.mark.parametrize('change', ['product', 'plan', 'prepaid', 'duplicate'])
def test_wrong_product_rejected(service, change):
    value = purchase()
    if change == 'product':
        value['lineItems'][0]['productId'] = 'other'
    elif change == 'plan':
        value['lineItems'][0]['offerDetails']['basePlanId'] = 'unknown'
    elif change == 'prepaid':
        del value['lineItems'][0]['autoRenewingPlan']
    else:
        value['lineItems'].append(deepcopy(value['lineItems'][0]))
    with pytest.raises(HTTPException, match='Produk langganan'):
        billing.subscription_fields(value, NOW)


def test_trial_and_grace_phase_come_from_google(service):
    assert billing.subscription_fields(purchase(trial=True), NOW)['phase'] == 'trial'
    assert billing.subscription_fields(purchase('IN_GRACE_PERIOD'), NOW)['phase'] == 'grace'


def test_offline_proof_is_signed_and_bound_to_account(service):
    entitlement = billing.subscription_fields(purchase(), NOW)
    proof = billing.sign_entitlement('alice', entitlement)
    header, payload, signature = proof.split('.')
    decode = lambda value: base64.urlsafe_b64decode(value + '=' * (-len(value) % 4))
    claims = json.loads(decode(payload))
    assert claims['sub'] == 'alice' and claims['aud'] == billing.PACKAGE
    assert claims['exp'] == int((NOW + timedelta(days=30)).timestamp())
    public = billing.signing_key().public_key()
    public.verify(decode(signature), f'{header}.{payload}'.encode(), padding.PKCS1v15(), hashes.SHA256())
    assert billing.sign_entitlement('alice', billing.empty_entitlement(NOW)) is None


def test_legacy_trial_cannot_restart_or_use_future_dates(service):
    assert billing.legacy_entitlement({'pro_preview': True}, NOW)['active'] is False
    assert billing.legacy_entitlement({'pro_trial_started': (NOW + timedelta(days=1)).isoformat()}, NOW)['active'] is False
    assert billing.legacy_entitlement({'pro_trial_started': (NOW - timedelta(days=4)).isoformat()}, NOW)['active'] is False
    assert billing.legacy_entitlement({'pro_trial_started': (NOW - timedelta(days=1)).isoformat()}, NOW)['active'] is True


def test_purchase_is_idempotent_and_tokens_are_encrypted(service):
    async def scenario():
        alice = service.db.users.rows[0]
        first = await service.verify('private-purchase-token', alice)
        second = await service.verify('private-purchase-token', alice)
        assert first['active'] and second['active'] and first['plan'] == 'monthly'
        assert len(service.db.play_subscriptions.rows) == 1
        row = service.db.play_subscriptions.rows[0]
        assert 'private-purchase-token' not in json.dumps(first)
        assert row['token_encrypted'] != 'private-purchase-token'
        assert 'lock_until' not in row
    asyncio.run(scenario())


def test_token_cannot_be_claimed_by_another_account(service):
    async def scenario():
        await service.verify('token', service.db.users.rows[0])
        with pytest.raises(HTTPException) as error:
            await service.verify('token', service.db.users.rows[1])
        assert error.value.status_code == 403
        assert service.db.play_subscriptions.rows[0]['user_id'] == 'alice'
    asyncio.run(scenario())


def test_missing_google_identity_does_not_grant(service):
    value = purchase()
    del value['externalAccountIdentifiers']
    service.play.get.return_value = value
    with pytest.raises(HTTPException) as error:
        asyncio.run(service.verify('unbound', service.db.users.rows[0]))
    assert error.value.status_code == 403


def test_guest_cannot_buy(service):
    with pytest.raises(HTTPException) as error:
        asyncio.run(service.prepare({'user_id': 'guest', 'guest': True}, 'monthly'))
    assert error.value.status_code == 403


def test_previous_trial_hides_google_trial_offer(service):
    service.db.settings.rows.append({'user_id': 'alice', 'pro_trial_started': (NOW - timedelta(days=9)).isoformat()})
    result = asyncio.run(service.prepare(service.db.users.rows[0], 'annual'))
    assert result['offer_id'] is None and result['trial_eligible'] is False


def test_pending_does_not_acknowledge_or_grant(service):
    service.play.get.return_value = purchase('PENDING')
    service.play.get.return_value['acknowledgementState'] = 'ACKNOWLEDGEMENT_STATE_PENDING'
    result = asyncio.run(service.verify('pending', service.db.users.rows[0]))
    assert not result['active']
    service.play.acknowledge.assert_not_awaited()


def test_failed_ack_is_persisted_and_retried(service):
    service.play.get.return_value['acknowledgementState'] = 'ACKNOWLEDGEMENT_STATE_PENDING'
    service.play.acknowledge.side_effect = HTTPException(503, 'temporary')
    asyncio.run(service.verify('token', service.db.users.rows[0]))
    assert service.db.play_subscriptions.rows[0]['ack_pending'] is True
    service.play.acknowledge.side_effect = None
    result = asyncio.run(service.reconcile())
    assert result['processed'] == 1 and result['retry_pending'] == 0
    assert service.db.play_subscriptions.rows[0]['ack_pending'] is False


@pytest.mark.parametrize('plan', ['monthly', 'annual'])
def test_checkout_and_acknowledgement_work_without_background_callbacks(service, monkeypatch, plan):
    for name in ('PLAY_RTDN_AUDIENCE', 'PLAY_RTDN_SERVICE_ACCOUNT_EMAIL',
                 'PLAY_SCHEDULER_AUDIENCE', 'PLAY_SCHEDULER_SERVICE_ACCOUNT_EMAIL'):
        monkeypatch.delenv(name, raising=False)
    service.play.get.return_value = purchase(plan=plan)
    service.play.get.return_value['acknowledgementState'] = 'ACKNOWLEDGEMENT_STATE_PENDING'
    alice = service.db.users.rows[0]
    prepared = asyncio.run(service.prepare(alice, plan))
    assert prepared['base_plan_id'] == plan
    result = asyncio.run(service.verify('license-test-token', alice))
    assert result['active'] and result['plan'] == plan and result['offline_proof']
    service.play.get.assert_awaited_once_with('license-test-token')
    service.play.acknowledge.assert_awaited_once_with('license-test-token')
    assert service.db.play_subscriptions.rows[0]['ack_pending'] is False
    assert service.db.play_events.rows == []


def test_restore_verification_retries_ack_without_scheduler(service):
    service.play.get.return_value['acknowledgementState'] = 'ACKNOWLEDGEMENT_STATE_PENDING'
    service.play.acknowledge.side_effect = HTTPException(503, 'temporary')
    alice = service.db.users.rows[0]
    asyncio.run(service.verify('license-test-token', alice))
    assert service.db.play_subscriptions.rows[0]['ack_pending'] is True
    service.play.acknowledge.side_effect = None
    result = asyncio.run(service.verify('license-test-token', alice))
    assert result['active'] and len(service.db.play_subscriptions.rows) == 1
    assert service.db.play_subscriptions.rows[0]['ack_pending'] is False
    assert service.play.get.await_count == 2 and service.play.acknowledge.await_count == 2


def test_plan_change_supersedes_old_purchase(service):
    async def scenario():
        await service.verify('old', service.db.users.rows[0])
        value = purchase(plan='annual', expiry=NOW + timedelta(days=365))
        value['linkedPurchaseToken'] = 'old'
        service.play.get.return_value = value
        result = await service.verify('new', service.db.users.rows[0])
        assert result['plan'] == 'annual'
        assert service.db.play_subscriptions.rows[0]['superseded_by'] == billing.token_hash('new')
    asyncio.run(scenario())


def test_pending_plan_change_keeps_previous_paid_access(service):
    async def scenario():
        await service.verify('old', service.db.users.rows[0])
        value = purchase('PENDING', plan='annual')
        value['linkedPurchaseToken'] = 'old'
        service.play.get.return_value = value
        result = await service.verify('new', service.db.users.rows[0])
        assert result['active'] and result['plan'] == 'monthly'
        assert 'superseded_by' not in service.db.play_subscriptions.rows[0]
    asyncio.run(scenario())


def test_webhook_deduplication_and_refetch_latest_status(service):
    async def scenario():
        value = {'packageName': billing.PACKAGE, 'subscriptionNotification': {'purchaseToken': 'token', 'notificationType': 2}}
        envelope = {'message': {'messageId': 'message-1', 'data': base64.b64encode(json.dumps(value).encode()).decode()}}
        await service.rtdn(envelope)
        assert (await service.rtdn(envelope))['duplicate']
        assert service.play.get.await_count == 1
        # An old notification cannot restore stale access; the current Google result wins.
        service.play.get.return_value = purchase('EXPIRED', expiry=NOW - timedelta(seconds=1))
        envelope['message']['messageId'] = 'message-2'
        await service.rtdn(envelope)
        assert not (await service.status(service.db.users.rows[0]))['active']
    asyncio.run(scenario())


def test_webhook_failure_is_not_marked_processed(service):
    service.play.get.side_effect = HTTPException(503, 'temporary')
    value = {'packageName': billing.PACKAGE, 'subscriptionNotification': {'purchaseToken': 'token'}}
    with pytest.raises(HTTPException):
        asyncio.run(service.rtdn({'message': {'messageId': 'retry', 'data': base64.b64encode(json.dumps(value).encode()).decode()}}))
    assert service.db.play_events.rows == []


def test_disabled_billing_prevents_new_checkout(service, monkeypatch):
    monkeypatch.setenv('PLAY_BILLING_ENABLED', 'false')
    with pytest.raises(HTTPException) as error:
        asyncio.run(service.prepare(service.db.users.rows[0], 'monthly'))
    assert error.value.status_code == 503


def test_disabled_sales_still_verify_existing_customers(service, monkeypatch):
    monkeypatch.setenv('PLAY_BILLING_ENABLED', 'false')
    result = asyncio.run(service.verify('existing', service.db.users.rows[0]))
    assert result['active'] and result['billing_enabled'] is False


def test_reconcile_removes_unavailable_expired_tokens_from_retry_batch(service):
    service.play.get.return_value['acknowledgementState'] = 'ACKNOWLEDGEMENT_STATE_PENDING'
    service.play.acknowledge.side_effect = HTTPException(503, 'temporary')
    asyncio.run(service.verify('old', service.db.users.rows[0]))
    service.play.get.side_effect = HTTPException(422, 'no longer available')
    assert asyncio.run(service.reconcile()) == {'processed': 1, 'retry_pending': 0}
    assert asyncio.run(service.reconcile()) == {'processed': 0, 'retry_pending': 0}
    assert not asyncio.run(service.status(service.db.users.rows[0]))['active']


@pytest.mark.parametrize('envelope', [
    {'message': []}, {'message': {'messageId': 123}},
    {'message': {'messageId': 'invalid', 'data': base64.b64encode(b'[]').decode()}},
    {'message': {'messageId': 'invalid', 'data': base64.b64encode(json.dumps({'packageName': billing.PACKAGE, 'subscriptionNotification': []}).encode()).decode()}},
])
def test_malformed_rtdn_rejected_without_crash(service, envelope):
    with pytest.raises(HTTPException) as error:
        asyncio.run(service.rtdn(envelope))
    assert error.value.status_code == 422


def test_paid_subscription_is_not_limited_by_expired_legacy_trial(service):
    service.db.settings.rows.append({'user_id': 'alice', 'pro_trial_started': (NOW - timedelta(days=30)).isoformat(), 'pro_preview': False})
    result = asyncio.run(service.verify('paid', service.db.users.rows[0]))
    assert result['active'] and result['source'] == 'google_play' and result['phase'] == 'paid'


@pytest.mark.parametrize('state', ['PENDING', 'PENDING_PURCHASE_CANCELED'])
def test_unpaid_checkout_preserves_original_legacy_trial(service, state):
    started = NOW - timedelta(days=1)
    service.db.settings.rows.append({'user_id': 'alice', 'pro_trial_started': started.isoformat()})
    service.play.get.return_value = purchase(state)
    result = asyncio.run(service.verify('unpaid-checkout', service.db.users.rows[0]))
    assert result['active'] and result['source'] == 'legacy_trial'
    assert result['expires_at'] == (started + timedelta(days=3)).isoformat()
    service.play.acknowledge.assert_not_awaited()


@pytest.mark.parametrize('previously_pending', [False, True])
def test_play_trial_cannot_bypass_legacy_trial_eligibility(service, previously_pending):
    service.db.settings.rows.append({'user_id': 'alice', 'pro_trial_started': (NOW - timedelta(days=9)).isoformat()})
    if previously_pending:
        service.play.get.return_value = purchase('PENDING')
        assert not asyncio.run(service.verify('extra-trial', service.db.users.rows[0]))['active']
    service.play.get.return_value = purchase(trial=True)
    with pytest.raises(HTTPException) as error:
        asyncio.run(service.verify('extra-trial', service.db.users.rows[0]))
    assert error.value.status_code == 403
    assert not asyncio.run(service.status(service.db.users.rows[0]))['active']
    service.play.acknowledge.assert_not_awaited()


@pytest.mark.parametrize('sales_enabled', ['true', 'false'])
def test_settings_cannot_start_or_forge_a_trial(service, monkeypatch, sales_enabled):
    import server
    monkeypatch.setattr(server, 'db', service.db)
    monkeypatch.setattr(server, 'billing', service)
    monkeypatch.setenv('PLAY_BILLING_ENABLED', sales_enabled)
    result = asyncio.run(server.save_settings(server.Settings(pro_preview=True, pro_trial_started=NOW.isoformat()), service.db.users.rows[0]))
    assert result.pro_preview is False and result.pro_trial_started is None


def test_settings_preserve_real_legacy_trial_date(service, monkeypatch):
    import server
    started = (NOW - timedelta(days=1)).isoformat()
    service.db.settings.rows.append({'user_id': 'alice', 'pro_trial_started': started})
    monkeypatch.setattr(server, 'db', service.db)
    monkeypatch.setattr(server, 'billing', service)
    result = asyncio.run(server.save_settings(server.Settings(pro_preview=False, pro_trial_started=NOW.isoformat()), service.db.users.rows[0]))
    assert result.pro_preview is True and result.pro_trial_started == started


def test_http_logs_do_not_emit_play_purchase_urls():
    import logging
    record = logging.LogRecord('httpx', logging.INFO, '', 1,
        'HTTP Request: GET https://androidpublisher.googleapis.com/tokens/secret-token', (), None)
    assert billing.PlayTokenLogFilter().filter(record) is False


@pytest.mark.parametrize('email,verified,issuer', [
    ('attacker@example.com', True, 'https://accounts.google.com'),
    ('push@example.com', False, 'https://accounts.google.com'),
    ('push@example.com', True, 'https://attacker.example.com'),
])
def test_google_job_rejects_wrong_sender(monkeypatch, email, verified, issuer):
    monkeypatch.setenv('TEST_AUD', 'https://azam.test/webhook')
    monkeypatch.setenv('TEST_EMAIL', 'push@example.com')
    monkeypatch.setattr(billing.id_token, 'verify_oauth2_token', lambda *args: {'email': email, 'email_verified': verified, 'iss': issuer})
    with pytest.raises(HTTPException) as error:
        asyncio.run(billing.authenticate_google_job('Bearer signed-google-token', 'TEST_AUD', 'TEST_EMAIL'))
    assert error.value.status_code == 401


def test_google_job_checks_audience_and_accepts_valid_sender(monkeypatch):
    monkeypatch.setenv('TEST_AUD', 'https://azam.test/webhook')
    monkeypatch.setenv('TEST_EMAIL', 'push@example.com')
    def verify(token, request, audience):
        assert audience == 'https://azam.test/webhook'
        return {'email': 'push@example.com', 'email_verified': True, 'iss': 'https://accounts.google.com'}
    monkeypatch.setattr(billing.id_token, 'verify_oauth2_token', verify)
    asyncio.run(billing.authenticate_google_job('Bearer token', 'TEST_AUD', 'TEST_EMAIL'))
