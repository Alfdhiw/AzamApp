"""Preparation must preserve identities, reject mismatches and never fake readiness."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path

from dotenv import dotenv_values, set_key
import pytest

MODULE = Path(__file__).resolve().parents[1] / 'scripts/setup_play_billing.py'
spec = importlib.util.spec_from_file_location('play_billing_setup', MODULE)
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


def test_preparation_preserves_keys_and_unrelated_environment(tmp_path):
    (tmp_path / 'backend').mkdir()
    (tmp_path / 'backend/.env').write_text('DB_NAME=keep-my-data\n', encoding='utf-8')
    first = setup.prepare(tmp_path, 'azamapp-f262c', 'https://azam-app-tau.vercel.app')
    before = dotenv_values(tmp_path / 'backend/.env', interpolate=False)
    setup.prepare(tmp_path, 'azamapp-f262c', 'https://azam-app-tau.vercel.app')
    assert dotenv_values(tmp_path / 'backend/.env', interpolate=False) == before
    assert before['DB_NAME'] == 'keep-my-data'
    assert before['PLAY_BILLING_ENABLED'] == 'false'
    assert first['service_account_configured'] is False
    status = setup.check(tmp_path, online=True)
    assert status['local_config_ready'] is False
    assert status['checks']['PLAY_SERVICE_ACCOUNT_JSON'] == 'missing_or_invalid'
    assert status['checks'][setup.PUBLIC_KEY] == 'ok'
    assert status['online_check'] == 'skipped_until_local_config_ready'
    frontend_file = (tmp_path / 'frontend/.env').read_text(encoding='utf-8')
    assert '\\n' not in frontend_file
    assert '-----BEGIN PUBLIC KEY-----\n' in frontend_file


def test_service_account_export_roundtrips_without_double_escaping(tmp_path):
    key = setup.rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(setup.serialization.Encoding.PEM, setup.serialization.PrivateFormat.PKCS8,
                            setup.serialization.NoEncryption()).decode()
    info = {'type': 'service_account', 'project_id': 'azam-play-billing',
            'client_email': 'azam-play-billing@azam-play-billing.iam.gserviceaccount.com',
            'token_uri': 'https://oauth2.googleapis.com/token', 'private_key': pem}
    path = tmp_path / 'account.json'
    path.write_text(json.dumps(info), encoding='utf-8')
    setup.prepare(tmp_path, 'azamapp-f262c', 'https://azam-app-tau.vercel.app', path)
    exported = dotenv_values(tmp_path / 'secrets/play-billing/backend-billing.env', interpolate=False)
    assert json.loads(exported['PLAY_SERVICE_ACCOUNT_JSON']) == info
    assert setup.credentials(exported['PLAY_SERVICE_ACCOUNT_JSON']).service_account_email == info['client_email']
    raw = (tmp_path / 'secrets/play-billing/backend-billing.env').read_text(encoding='utf-8')
    assert 'PLAY_SERVICE_ACCOUNT_JSON={' in raw
    status = setup.check(tmp_path)
    assert status['local_config_ready'] is True
    assert status['verifier_project_id'] == 'azam-play-billing'
    assert status['verifier_service_account_email'] == info['client_email']
    assert exported['PLAY_RTDN_SERVICE_ACCOUNT_EMAIL'].endswith('@azamapp-f262c.iam.gserviceaccount.com')


def test_mismatched_public_key_is_rejected_without_changing_backend(tmp_path):
    setup.prepare(tmp_path, 'azamapp-f262c', 'https://azam-app-tau.vercel.app')
    other = tmp_path / 'other'
    setup.prepare(other, 'azamapp-f262c', 'https://azam-app-tau.vercel.app')
    original = (tmp_path / 'backend/.env').read_bytes()
    set_key(str(tmp_path / 'frontend/.env'), setup.PUBLIC_KEY,
            dotenv_values(other / 'frontend/.env')[setup.PUBLIC_KEY])
    with pytest.raises(ValueError, match='Frontend public key differs'):
        setup.prepare(tmp_path, 'azamapp-f262c', 'https://azam-app-tau.vercel.app')
    assert (tmp_path / 'backend/.env').read_bytes() == original


def test_invalid_google_json_does_not_write_configuration(tmp_path):
    fake = tmp_path / 'wrong.json'
    fake.write_text(json.dumps({'project_info': {'project_id': 'firebase-only'}}), encoding='utf-8')
    with pytest.raises(ValueError):
        setup.prepare(tmp_path, 'azamapp-f262c', 'https://azam-app-tau.vercel.app', fake)
    assert not (tmp_path / 'backend/.env').exists()


@pytest.mark.parametrize('url', ['http://unsafe.example', 'https://user:secret@example.com',
                               'https://example.com/api', 'https://example.com?secret=1'])
def test_invalid_callback_origin_rejected(tmp_path, url):
    with pytest.raises(ValueError):
        setup.prepare(tmp_path, 'azamapp-f262c', url)


@pytest.fixture
def checkout_configuration(tmp_path, monkeypatch):
    for name in (*setup.VARIABLES, setup.PUBLIC_KEY):
        monkeypatch.delenv(name, raising=False)
    key = setup.rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(setup.serialization.Encoding.PEM, setup.serialization.PrivateFormat.PKCS8,
                            setup.serialization.NoEncryption()).decode()
    account_file = tmp_path / 'account.json'
    account_file.write_text(json.dumps({
        'type': 'service_account', 'project_id': 'azam-play-billing',
        'client_email': 'azam-play-billing@azam-play-billing.iam.gserviceaccount.com',
        'token_uri': 'https://oauth2.googleapis.com/token', 'private_key': pem,
    }), encoding='utf-8')
    setup.prepare(tmp_path, 'azam-play-billing', 'https://azam-app-tau.vercel.app', account_file)
    # Callback configuration is optional for initial checkout testing, not for full setup.
    for name in setup.VARIABLES[5:]:
        set_key(str(tmp_path / 'backend/.env'), name, '')
    return tmp_path


def test_checkout_only_does_not_require_callbacks_or_change_files(checkout_configuration):
    root = checkout_configuration
    paths = (root / 'backend/.env', root / 'frontend/.env', root / 'secrets/play-billing/backend-billing.env')
    before = {path: path.read_bytes() for path in paths}
    result = setup.check(root, checkout_only=True)
    assert result['validation_scope'] == 'checkout_only'
    assert result['checkout_config_ready'] and result['required_config_ready']
    assert not result['local_config_ready'] and not result['background_callback_config_ready']
    assert not result['checkout_enabled'] and not result['google_access_verified']
    assert {path: path.read_bytes() for path in paths} == before


def test_default_check_still_requires_callback_configuration(checkout_configuration, monkeypatch):
    online = []
    monkeypatch.setattr(setup, 'check_google', lambda config: online.append(True))
    result = setup.check(checkout_configuration, online=True)
    assert result['validation_scope'] == 'full'
    assert not result['required_config_ready'] and result['checkout_config_ready']
    assert result['online_check'] == 'skipped_until_local_config_ready'
    assert not online


@pytest.mark.parametrize('products_ready', [True, False])
def test_checkout_only_cli_checks_real_catalog_readiness(checkout_configuration, monkeypatch, capsys, products_ready):
    calls = []
    def online(config):
        calls.append(config)
        return {'google_access_verified': True, 'products_ready': products_ready}
    monkeypatch.setattr(setup, 'ROOT', checkout_configuration)
    monkeypatch.setattr(setup, 'check_google', online)
    monkeypatch.setattr(setup.sys, 'argv', ['setup_play_billing.py', 'check', '--checkout-only', '--online'])
    assert setup.main() == (0 if products_ready else 2)
    result = json.loads(capsys.readouterr().out)
    assert len(calls) == 1 and result['products_ready'] is products_ready
    assert result['required_config_ready'] and not result['background_callback_config_ready']
    assert not result['checkout_enabled']
    assert 'private_key' not in json.dumps(result)


@pytest.mark.parametrize('name', [
    'PLAY_ACCOUNT_HMAC_KEY', 'PLAY_TOKEN_ENCRYPTION_KEY', 'PRO_OFFLINE_PRIVATE_KEY',
    'PLAY_SERVICE_ACCOUNT_JSON', setup.PUBLIC_KEY,
])
def test_checkout_only_still_rejects_missing_core_credentials(checkout_configuration, monkeypatch, name):
    monkeypatch.setenv(name, '')
    monkeypatch.setattr(setup, 'check_google', lambda config: pytest.fail('Invalid configuration must not contact Google'))
    result = setup.check(checkout_configuration, online=True, checkout_only=True)
    assert not result['checkout_config_ready'] and not result['required_config_ready']
    assert result['checks'][name] == 'missing_or_invalid'
    assert not result['google_access_verified']


def test_google_check_uses_official_catalog_paths_and_indonesia_trial(monkeypatch):
    calls = []
    class Session:
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def get(self, url, timeout):
            calls.append(url)
            if url.endswith('/azam_pro'):
                value = {'basePlans': [{'basePlanId': plan, 'state': 'ACTIVE',
                         'autoRenewingBasePlanType': {'billingPeriodDuration': period},
                         'regionalConfigs': [{'regionCode': 'ID', 'newSubscriberAvailability': True}]}
                         for plan, period in [('monthly', 'P1M'), ('annual', 'P1Y')]]}
            else:
                value = {'state': 'ACTIVE', 'phases': [{'duration': 'P3D', 'recurrenceCount': 1,
                         'regionalConfigs': [{'regionCode': 'ID', 'free': {}}]}]}
            return type('Response', (), {'status_code': 200, 'json': lambda _: value})()
    monkeypatch.setattr(setup, 'credentials', lambda _: object())
    monkeypatch.setattr(setup, 'AuthorizedSession', lambda _: Session())
    result = setup.check_google({'PLAY_SERVICE_ACCOUNT_JSON': 'unused'})
    assert result['products_ready'] is True
    assert len(calls) == 3
    assert all('/monetization/' not in url and '/purchases/' not in url for url in calls)
    assert calls[1].endswith('/subscriptions/azam_pro/basePlans/monthly/offers/trial-monthly-3d')


@pytest.mark.parametrize('reason', ['SERVICE_DISABLED', 'PERMISSION_DENIED'])
def test_google_error_points_to_correct_project_without_provider_secrets(monkeypatch, reason):
    class Session:
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def get(self, url, timeout):
            value = {'error': {'message': 'sensitive-provider-message-not-for-output',
                              'details': [{'@type': 'type.googleapis.com/google.rpc.ErrorInfo', 'reason': reason}]}}
            return type('Response', (), {'status_code': 403, 'json': lambda _: value})()
    account = type('Account', (), {'project_id': 'azam-play-billing'})()
    monkeypatch.setattr(setup, 'credentials', lambda _: account)
    monkeypatch.setattr(setup, 'AuthorizedSession', lambda _: Session())
    result = setup.check_google({'PLAY_SERVICE_ACCOUNT_JSON': 'unused'})
    assert result['google_access_verified'] is False
    assert result['google_error_reasons'] == [reason]
    assert 'sensitive-provider-message-not-for-output' not in json.dumps(result)
    if reason == 'SERVICE_DISABLED':
        assert result['api_enable_url'].endswith('?project=azam-play-billing')
        assert result['online_check'] == 'enable_androidpublisher_api_in_verifier_project'
    else:
        assert 'api_enable_url' not in result
