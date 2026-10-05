"""Google Play subscriptions: server verification, account binding and offline proofs.

No client-supplied price/expiry grants access. Secrets and purchase tokens never
leave the server (except the token initially supplied by Play on the device).
"""
from __future__ import annotations

import base64
import asyncio
import hashlib
import hmac
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from urllib.parse import quote
from uuid import uuid4
from typing import Literal

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from fastapi import HTTPException
from fastapi.concurrency import run_in_threadpool
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token, service_account
from pymongo.errors import DuplicateKeyError
from pydantic import BaseModel

PRODUCT = 'azam_pro'
PACKAGE = 'com.emergent.qurandaily.fst79v'
PLANS = {'monthly': 'trial-monthly-3d', 'annual': 'trial-annual-3d'}
ACCESS_STATES = {'SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED'}
UTC = timezone.utc


class ProEntitlement(BaseModel):
    """Public contract mirrored by frontend/src/pro.ts; never contains a token."""
    active: bool
    source: Literal['none', 'legacy_trial', 'google_play']
    phase: Literal['trial', 'paid', 'grace']
    plan: Literal['monthly', 'annual'] | None = None
    expires_at: str | None = None
    auto_renew: bool = False
    verified_at: str | None = None
    server_time: str
    state: str = 'none'
    offline_proof: str | None = None
    billing_enabled: bool = False
    trial_eligible: bool = False


class PlayTokenLogFilter(logging.Filter):
    def filter(self, record):
        return 'androidpublisher.googleapis.com' not in record.getMessage()


# HTTPX INFO logs include request URLs (purchase tokens). Never emit those.
logging.getLogger('httpx').addFilter(PlayTokenLogFilter())
logging.getLogger('httpcore').setLevel(logging.WARNING)


class TimedGoogleRequest(GoogleRequest):
    def __call__(self, *args, **kwargs):
        kwargs['timeout'] = 10
        return super().__call__(*args, **kwargs)


def utcnow():
    return datetime.now(UTC)


def parse_time(value):
    if not value:
        return None
    try:
        parsed = value if isinstance(value, datetime) else datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        return parsed.replace(tzinfo=UTC) if parsed.tzinfo is None else parsed.astimezone(UTC)
    except (TypeError, ValueError):
        return None


def iso(value):
    return value.isoformat() if value else None


def enabled():
    return os.environ.get('PLAY_BILLING_ENABLED', 'false').lower() == 'true'


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def account_id(user_id):
    secret = os.environ.get('PLAY_ACCOUNT_HMAC_KEY', '')
    if len(secret) < 32:
        raise HTTPException(503, 'Konfigurasi pembayaran belum tersedia.')
    return hmac.new(secret.encode(), user_id.encode(), hashlib.sha256).hexdigest()


def empty_entitlement(now=None):
    return {'active': False, 'source': 'none', 'phase': 'paid', 'plan': None,
            'expires_at': None, 'auto_renew': False, 'verified_at': None,
            'server_time': iso(now or utcnow()), 'state': 'none', 'offline_proof': None}


def legacy_entitlement(settings, now=None):
    now = now or utcnow()
    result = empty_entitlement(now)
    started = parse_time((settings or {}).get('pro_trial_started'))
    if started and started <= now:
        expiry = started + timedelta(days=3)
        result.update(source='legacy_trial', phase='trial', expires_at=iso(expiry),
                      active=expiry > now, state='legacy_trial')
    return result


def subscription_fields(purchase, now=None):
    """Map only Google's currently purchased single-entitlement line item."""
    now = now or utcnow()
    items = [item for item in purchase.get('lineItems', [])
             if item.get('productId') == PRODUCT and item.get('offerDetails', {}).get('basePlanId') in PLANS
             and not item.get('deferredItemReplacement')]
    if len(items) != 1 or 'autoRenewingPlan' not in items[0]:
        raise HTTPException(422, 'Produk langganan tidak sesuai.')
    item = items[0]
    state = purchase.get('subscriptionState', '')
    expiry = parse_time(item.get('expiryTime'))
    phase = 'grace' if state == 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD' else (
        'trial' if 'freeTrial' in item.get('offerPhase', {}) else 'paid')
    return {'active': state in ACCESS_STATES and expiry is not None and expiry > now,
            'source': 'google_play', 'phase': phase,
            'plan': item['offerDetails']['basePlanId'], 'expires_at': iso(expiry),
            'expiry_date': expiry, 'auto_renew': bool(item['autoRenewingPlan'].get('autoRenewEnabled')),
            'state': state, 'offer_id': item.get('offerDetails', {}).get('offerId'),
            'test_purchase': 'testPurchase' in purchase}


def signing_key():
    value = os.environ.get('PRO_OFFLINE_PRIVATE_KEY', '').replace('\\n', '\n')
    if not value:
        return None
    try:
        key = serialization.load_pem_private_key(value.encode(), password=None)
        if not isinstance(key, rsa.RSAPrivateKey) or key.key_size < 2048:
            raise ValueError('RSA key required')
        return key
    except (TypeError, ValueError) as exc:
        raise HTTPException(503, 'Konfigurasi validasi Pro belum tersedia.') from exc


def sign_entitlement(user_id, entitlement):
    key = signing_key()
    expiry = parse_time(entitlement.get('expires_at'))
    if not key or not entitlement.get('active') or not expiry:
        return None
    def encode(value):
        return base64.urlsafe_b64encode(json.dumps(value, separators=(',', ':')).encode()).rstrip(b'=').decode()
    claims = {'sub': user_id, 'aud': PACKAGE, 'iss': 'azam-pro', 'exp': int(expiry.timestamp()),
              'iat': int(utcnow().timestamp()), 'source': entitlement['source']}
    message = f'{encode({"alg": "RS256", "typ": "JWT"})}.{encode(claims)}'
    signature = key.sign(message.encode(), padding.PKCS1v15(), hashes.SHA256())
    return f'{message}.{base64.urlsafe_b64encode(signature).rstrip(b"=").decode()}'


class PlayGateway:
    def __init__(self, http):
        self.http = http
        self._credentials = None
        self._auth_lock = asyncio.Lock()

    async def authorization(self):
        try:
            async with self._auth_lock:
                if self._credentials is None:
                    info = json.loads(os.environ['PLAY_SERVICE_ACCOUNT_JSON'])
                    self._credentials = service_account.Credentials.from_service_account_info(
                        info, scopes=['https://www.googleapis.com/auth/androidpublisher'])
                if not self._credentials.valid:
                    await run_in_threadpool(self._credentials.refresh, TimedGoogleRequest())
            return {'Authorization': f'Bearer {self._credentials.token}'}
        except Exception as exc:
            raise HTTPException(503, 'Layanan pembayaran belum dapat dijangkau.') from exc

    async def call(self, path, *, method='GET'):
        try:
            response = await self.http.request(method,
                f'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{PACKAGE}/{path}',
                headers=await self.authorization(), **({'json': {}} if method == 'POST' else {}))
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(503, 'Verifikasi pembayaran sementara tidak tersedia.') from exc
        if response.status_code in (404, 410):
            raise HTTPException(422, 'Transaksi Google Play tidak ditemukan atau sudah tidak tersedia.')
        if response.status_code >= 400:
            # Do not propagate a provider error body or URL containing a token.
            raise HTTPException(503, 'Verifikasi pembayaran sementara tidak tersedia.')
        try:
            return response.json() if response.content else {}
        except ValueError as exc:
            raise HTTPException(503, 'Respons verifikasi pembayaran belum tersedia.') from exc

    async def get(self, token):
        return await self.call(f'purchases/subscriptionsv2/tokens/{quote(token, safe="")}')

    async def acknowledge(self, token):
        await self.call(f'purchases/subscriptions/{PRODUCT}/tokens/{quote(token, safe="")}:acknowledge', method='POST')


class BillingService:
    def __init__(self, db, http):
        self.db = db
        self.play = PlayGateway(http)

    async def indexes(self):
        await self.db.play_subscriptions.create_index('token_hash', unique=True)
        await self.db.play_subscriptions.create_index([('user_id', 1), ('verified_at', -1)])
        await self.db.play_subscriptions.create_index([('ack_pending', 1), ('verified_at', 1)])
        await self.db.play_events.create_index('message_id', unique=True)
        await self.db.play_events.create_index('purge_at', expireAfterSeconds=0)
        await self.db.users.create_index('play_account_id', unique=True, sparse=True)

    def require_ready(self, require_enabled=True):
        # The sales switch must not disable verification of existing customers.
        if require_enabled and not enabled():
            raise HTTPException(503, 'Pembayaran Google Play belum diaktifkan.')
        try:
            Fernet(os.environ['PLAY_TOKEN_ENCRYPTION_KEY'].encode())
            json.loads(os.environ['PLAY_SERVICE_ACCOUNT_JSON'])
            account_id('configuration-check')
            if signing_key() is None:
                raise ValueError('offline signing key required')
        except (KeyError, ValueError, TypeError) as exc:
            raise HTTPException(503, 'Konfigurasi pembayaran belum tersedia.') from exc

    async def status(self, user, settings=None):
        now = utcnow()
        if settings is None:
            settings = await self.db.settings.find_one({'user_id': user['user_id']}) or {}
        records = await self.db.play_subscriptions.find(
            {'user_id': user['user_id'], 'superseded_by': {'$exists': False}}).sort('verified_at', -1).to_list(20)
        records = [record for record in records if record.get('state')]
        if records:
            valid = [record for record in records if record.get('state') in ACCESS_STATES
                     and (parse_time(record.get('expires_at')) or now) > now]
            record = max(valid, key=lambda value: parse_time(value['expires_at'])) if valid else records[0]
            result = {key: record.get(key) for key in ('source', 'phase', 'plan', 'expires_at', 'auto_renew', 'state')}
            result.update(active=bool(valid), verified_at=iso(parse_time(record.get('verified_at'))), server_time=iso(now))
            if not valid and all(record.get('state') in (
                    'SUBSCRIPTION_STATE_PENDING', 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED') for record in records):
                legacy = legacy_entitlement(settings, now)
                if legacy['active']:
                    # An unpaid checkout must not revoke an existing legacy
                    # trial before its original expiry. It grants no new time.
                    result = legacy
        else:
            result = legacy_entitlement(settings, now)
        result['offline_proof'] = sign_entitlement(user['user_id'], result)
        result['billing_enabled'] = enabled()
        result['trial_eligible'] = not user.get('guest') and not settings.get('pro_trial_started') and not await self.db.play_subscriptions.find_one({'user_id': user['user_id'], 'state': {'$exists': True}})
        return result

    async def prepare(self, user, plan):
        self.require_ready()
        if user.get('guest'):
            raise HTTPException(403, 'Hubungkan akun Google sebelum berlangganan.')
        identifier = account_id(user['user_id'])
        await self.db.users.update_one({'user_id': user['user_id']}, {'$set': {'play_account_id': identifier}})
        status = await self.status(user)
        return {'product_id': PRODUCT, 'base_plan_id': plan, 'offer_id': PLANS[plan] if status['trial_eligible'] else None,
                'obfuscated_account_id': identifier, 'trial_eligible': status['trial_eligible']}

    async def verify(self, token, requested_user=None):
        self.require_ready(require_enabled=False)
        hashed, lease = token_hash(token), uuid4().hex
        now = utcnow()
        try:
            record = await self.db.play_subscriptions.find_one_and_update(
                {'token_hash': hashed, '$or': [{'lock_until': {'$lte': now}}, {'lock_until': {'$exists': False}}]},
                {'$set': {'lease': lease, 'lock_until': now + timedelta(seconds=90)},
                 '$setOnInsert': {'token_hash': hashed}}, upsert=True, return_document=True)
        except DuplicateKeyError as exc:
            raise HTTPException(409, 'Transaksi sedang diverifikasi. Silakan coba lagi.') from exc
        try:
            purchase = await self.play.get(token)
            identifier = purchase.get('externalAccountIdentifiers', {}).get('obfuscatedExternalAccountId')
            identifier = identifier or purchase.get('outOfAppPurchaseContext', {}).get('expiredExternalAccountIdentifiers', {}).get('obfuscatedExternalAccountId')
            user = await self.db.users.find_one({'play_account_id': identifier}) if identifier else None
            linked = purchase.get('linkedPurchaseToken') or purchase.get('outOfAppPurchaseContext', {}).get('expiredPurchaseToken')
            previous = await self.db.play_subscriptions.find_one({'token_hash': token_hash(linked)}) if linked else None
            owner = record.get('user_id') or (user or {}).get('user_id') or (previous or {}).get('user_id')
            if not owner or (user and user['user_id'] != owner) or (previous and previous.get('user_id') not in (None, owner)):
                raise HTTPException(403, 'Identitas akun pembelian tidak dapat diverifikasi.')
            if requested_user and (requested_user.get('guest') or requested_user['user_id'] != owner):
                raise HTTPException(403, 'Pembelian ini terkait dengan akun Azam lain.')
            user = user or await self.db.users.find_one({'user_id': owner})
            if not user or user.get('guest'):
                raise HTTPException(403, 'Akun pembelian tidak tersedia.')
            if identifier and not hmac.compare_digest(identifier, account_id(owner)):
                raise HTTPException(403, 'Identitas akun pembelian tidak sesuai.')
            fields = subscription_fields(purchase)
            # Recheck on every transition, including PENDING -> trial. An
            # existing token record does not establish eligibility for a trial.
            if fields['phase'] == 'trial':
                history = await self.db.settings.find_one({'user_id': owner}) or {}
                if history.get('pro_trial_started'):
                    raise HTTPException(403, 'Akun ini sudah menggunakan trial Azam. Pilih paket tanpa trial melalui Google Play.')
            fields.update(user_id=owner, verified_at=utcnow(),
                          token_encrypted=Fernet(os.environ['PLAY_TOKEN_ENCRYPTION_KEY'].encode()).encrypt(token.encode()).decode(),
                          ack_pending=purchase.get('acknowledgementState') != 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
                          and fields['state'] not in ('SUBSCRIPTION_STATE_PENDING', 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED'))
            changed = await self.db.play_subscriptions.update_one({'token_hash': hashed, 'lease': lease}, {'$set': fields})
            if not changed.matched_count:
                raise HTTPException(409, 'Verifikasi perlu diulang.')
            if previous and previous.get('user_id') == owner and fields['state'] not in (
                    'SUBSCRIPTION_STATE_PENDING', 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED'):
                await self.db.play_subscriptions.update_one({'token_hash': token_hash(linked)}, {'$set': {'superseded_by': hashed}})
            if fields['ack_pending']:
                try:
                    await self.play.acknowledge(token)
                    await self.db.play_subscriptions.update_one({'token_hash': hashed, 'lease': lease}, {'$set': {'ack_pending': False}})
                except HTTPException:
                    # Durable ack_pending is retried by reconcile; never expose provider/token details.
                    pass
            return await self.status(user)
        finally:
            await self.db.play_subscriptions.update_one({'token_hash': hashed, 'lease': lease}, {'$unset': {'lock_until': '', 'lease': ''}})

    async def rtdn(self, envelope):
        message = envelope.get('message', {})
        if not isinstance(message, dict):
            raise HTTPException(422, 'Pesan Google tidak valid.')
        message_id = message.get('messageId', '')
        if not isinstance(message_id, str) or not message_id or len(message_id) > 200:
            raise HTTPException(422, 'Pesan Google tidak valid.')
        if await self.db.play_events.find_one({'message_id': message_id, 'done': True}):
            return {'processed': True, 'duplicate': True}
        try:
            payload = json.loads(base64.b64decode(message.get('data', ''), validate=True))
        except (ValueError, TypeError) as exc:
            raise HTTPException(422, 'Pesan Google tidak valid.') from exc
        if not isinstance(payload, dict):
            raise HTTPException(422, 'Pesan Google tidak valid.')
        if payload.get('packageName') != PACKAGE:
            raise HTTPException(403, 'Package Google tidak sesuai.')
        notification = payload.get('subscriptionNotification', {})
        if not isinstance(notification, dict):
            raise HTTPException(422, 'Pesan transaksi tidak valid.')
        token = notification.get('purchaseToken')
        if token:
            if not isinstance(token, str) or len(token) > 8192:
                raise HTTPException(422, 'Pesan transaksi tidak valid.')
            await self.verify(token)
        try:
            await self.db.play_events.update_one({'message_id': message_id}, {'$set': {
                'done': True, 'processed_at': utcnow(), 'purge_at': utcnow() + timedelta(days=30)}}, upsert=True)
        except DuplicateKeyError:
            # Parallel push deliveries are harmless only after another worker succeeded.
            if not await self.db.play_events.find_one({'message_id': message_id, 'done': True}):
                raise HTTPException(503, 'Pemrosesan pesan perlu diulang.')
        return {'processed': True}

    async def reconcile(self):
        self.require_ready(require_enabled=False)
        now = utcnow()
        query = {'token_encrypted': {'$exists': True}, 'superseded_by': {'$exists': False}, '$or': [
            {'ack_pending': True}, {'state': {'$in': list(ACCESS_STATES)}, 'verified_at': {'$lt': now - timedelta(hours=24)}},
            {'state': {'$in': ['SUBSCRIPTION_STATE_PENDING', 'SUBSCRIPTION_STATE_ON_HOLD', 'SUBSCRIPTION_STATE_PAUSED']},
             'verified_at': {'$lt': now - timedelta(hours=6)}}]}
        records = await self.db.play_subscriptions.find(query).sort([('ack_pending', -1), ('verified_at', 1)]).to_list(20)
        processed = failures = 0
        semaphore = asyncio.Semaphore(3)
        async def process(record):
            nonlocal processed, failures
            async with semaphore:
                try:
                    token = Fernet(os.environ['PLAY_TOKEN_ENCRYPTION_KEY'].encode()).decrypt(record['token_encrypted'].encode()).decode()
                    await self.verify(token)
                    processed += 1
                except HTTPException as exc:
                    if exc.status_code == 422:
                        # Google no longer exposes long-expired tokens. Stop retrying
                        # these instead of starving the next bounded batch forever.
                        await self.db.play_subscriptions.update_one({'token_hash': record['token_hash']}, {'$set': {
                            'state': 'SUBSCRIPTION_STATE_EXPIRED', 'active': False, 'ack_pending': False,
                            'verified_at': utcnow()}})
                        processed += 1
                    else:
                        failures += 1
                except Exception:
                    failures += 1
        try:
            # A bounded request is safe for serverless hosting. Unprocessed work
            # remains durable and will be picked up by the next Scheduler call.
            await asyncio.wait_for(asyncio.gather(*(process(record) for record in records)), timeout=45)
        except TimeoutError:
            failures = len(records) - processed
        return {'processed': processed, 'retry_pending': failures}


async def authenticate_google_job(authorization, audience_env, email_env):
    audience, email = os.environ.get(audience_env), os.environ.get(email_env)
    if not audience or not email:
        raise HTTPException(503, 'Konfigurasi callback pembayaran belum tersedia.')
    if not authorization or not authorization.startswith('Bearer '):
        raise HTTPException(401, 'Autentikasi Google diperlukan.')
    try:
        claims = await run_in_threadpool(id_token.verify_oauth2_token, authorization[7:], TimedGoogleRequest(), audience)
        if claims.get('iss') not in ('accounts.google.com', 'https://accounts.google.com') or claims.get('email') != email or claims.get('email_verified') is not True:
            raise ValueError('invalid sender')
    except Exception as exc:
        raise HTTPException(401, 'Identitas callback Google tidak valid.') from exc
