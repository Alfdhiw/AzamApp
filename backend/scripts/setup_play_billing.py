"""Prepare/check Play billing without printing credentials or making purchases.

Generated secret files are intentionally outside backend/frontend source folders.
Repeated preparation preserves existing keys. Use --online for read-only Play checks.
Use check --checkout-only for initial license-tester checks without RTDN/Scheduler.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import secrets
import sys
from urllib.parse import urlparse

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from dotenv import dotenv_values, set_key
from google.auth.transport.requests import AuthorizedSession
from google.oauth2 import service_account

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))
from billing import PACKAGE, PLANS, PRODUCT  # noqa: E402

VARIABLES = (
    'PLAY_BILLING_ENABLED', 'PLAY_SERVICE_ACCOUNT_JSON', 'PLAY_ACCOUNT_HMAC_KEY',
    'PLAY_TOKEN_ENCRYPTION_KEY', 'PRO_OFFLINE_PRIVATE_KEY', 'PLAY_RTDN_AUDIENCE',
    'PLAY_RTDN_SERVICE_ACCOUNT_EMAIL', 'PLAY_SCHEDULER_AUDIENCE',
    'PLAY_SCHEDULER_SERVICE_ACCOUNT_EMAIL',
)
PUBLIC_KEY = 'EXPO_PUBLIC_PRO_OFFLINE_PUBLIC_KEY'


def read_env(path):
    return {name: value or '' for name, value in dotenv_values(path, interpolate=False).items()}


def private_key(value):
    key = serialization.load_pem_private_key(value.replace('\\n', '\n').encode(), password=None)
    if not isinstance(key, rsa.RSAPrivateKey) or key.key_size < 2048:
        raise ValueError('PRO_OFFLINE_PRIVATE_KEY must be RSA with at least 2048 bits.')
    return key


def public_pem(key):
    return key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo).decode()


def credentials(value):
    info = json.loads(value)
    if (not isinstance(info, dict) or info.get('type') != 'service_account'
            or not info.get('project_id') or not info.get('client_email', '').endswith('.iam.gserviceaccount.com')
            or info.get('token_uri') != 'https://oauth2.googleapis.com/token'):
        raise ValueError('Use the dedicated Google Play service-account JSON, not google-services.json.')
    return service_account.Credentials.from_service_account_info(
        info, scopes=['https://www.googleapis.com/auth/androidpublisher'])


def backend_url(value):
    parsed = urlparse(value)
    if (parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password
            or parsed.query or parsed.fragment or parsed.path not in ('', '/')):
        raise ValueError('Backend URL must be an HTTPS origin without /api or query parameters.')
    return value.rstrip('/')


def write_env(path, values):
    path.parent.mkdir(parents=True, exist_ok=True)
    for name, value in values.items():
        # Real multiline PEM is read identically by Python dotenv and Expo's
        # Node parser. Compact JSON stays unquoted so private_key backslashes
        # survive both parsers without Python's single-quote escape rules.
        quote_mode = 'never' if name == 'PLAY_SERVICE_ACCOUNT_JSON' and value else 'always'
        set_key(str(path), name, value, quote_mode=quote_mode)


def save_key(path, data):
    if path.exists():
        if path.read_bytes() != data:
            raise ValueError(f'Existing key differs: {path.name}. Refusing to rotate keys automatically.')
        return
    with path.open('xb') as stream:
        stream.write(data)
    path.chmod(0o600)


def prepare(root, project, url, account_file=None):
    if not re.fullmatch(r'[a-z][a-z0-9-]{4,28}[a-z0-9]', project):
        raise ValueError('A valid Google Cloud project ID is required.')
    url = backend_url(url)
    backend_path, frontend_path = root / 'backend/.env', root / 'frontend/.env'
    existing, frontend = read_env(backend_path), read_env(frontend_path)
    directory = root / 'secrets/play-billing'
    saved_private = directory / 'azam-pro-private.pem'
    existing_private = existing.get('PRO_OFFLINE_PRIVATE_KEY', '')
    if not existing_private and saved_private.exists():
        existing_private = saved_private.read_text(encoding='utf-8')
    key = private_key(existing_private) if existing_private else rsa.generate_private_key(
        public_exponent=65537, key_size=2048)
    public = public_pem(key)
    if frontend.get(PUBLIC_KEY):
        previous_public = serialization.load_pem_public_key(frontend[PUBLIC_KEY].replace('\\n', '\n').encode())
        if previous_public.public_bytes(serialization.Encoding.PEM,
                serialization.PublicFormat.SubjectPublicKeyInfo) != public.encode():
            raise ValueError('Frontend public key differs from the backend key. Resolve the mismatch before preparing.')
    hmac_key = existing.get('PLAY_ACCOUNT_HMAC_KEY') or secrets.token_urlsafe(48)
    if len(hmac_key) < 32:
        raise ValueError('Existing PLAY_ACCOUNT_HMAC_KEY is too short. No keys were changed.')
    encryption_key = existing.get('PLAY_TOKEN_ENCRYPTION_KEY') or Fernet.generate_key().decode()
    Fernet(encryption_key.encode())
    account_json = (Path(account_file).read_text(encoding='utf-8-sig') if account_file
                    else existing.get('PLAY_SERVICE_ACCOUNT_JSON', ''))
    if account_json:
        credentials(account_json)
        account_json = json.dumps(json.loads(account_json), separators=(',', ':'))
    private = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                               serialization.NoEncryption()).decode()
    values = {
        'PLAY_BILLING_ENABLED': existing.get('PLAY_BILLING_ENABLED') or 'false',
        'PLAY_SERVICE_ACCOUNT_JSON': account_json,
        'PLAY_ACCOUNT_HMAC_KEY': hmac_key,
        'PLAY_TOKEN_ENCRYPTION_KEY': encryption_key,
        'PRO_OFFLINE_PRIVATE_KEY': private,
        'PLAY_RTDN_AUDIENCE': f'{url}/api/billing/google-play/rtdn',
        'PLAY_RTDN_SERVICE_ACCOUNT_EMAIL': f'azam-play-push@{project}.iam.gserviceaccount.com',
        'PLAY_SCHEDULER_AUDIENCE': f'{url}/api/billing/reconcile',
        'PLAY_SCHEDULER_SERVICE_ACCOUNT_EMAIL': f'azam-play-scheduler@{project}.iam.gserviceaccount.com',
    }
    # Never silently replace an already configured callback identity/audience.
    for name in VARIABLES[5:]:
        if existing.get(name):
            values[name] = existing[name]
    directory.mkdir(parents=True, exist_ok=True)
    save_key(saved_private, private.encode())
    save_key(directory / 'azam-pro-public.pem', public.encode())
    write_env(backend_path, values)
    write_env(frontend_path, {PUBLIC_KEY: public})
    write_env(directory / 'backend-billing.env', values)
    write_env(directory / 'eas-public.env', {PUBLIC_KEY: public})
    return {'prepared': True, 'keys_preserved_on_rerun': True,
            'secrets_directory': str(directory), 'checkout_enabled': values['PLAY_BILLING_ENABLED'].lower() == 'true',
            'service_account_configured': bool(account_json),
            'rtdn_endpoint': values['PLAY_RTDN_AUDIENCE'],
            'scheduler_endpoint': values['PLAY_SCHEDULER_AUDIENCE']}


def check(root, online=False, checkout_only=False):
    config = read_env(root / 'backend/.env')
    config.update({name: os.environ[name] for name in VARIABLES if name in os.environ})
    frontend = read_env(root / 'frontend/.env')
    if PUBLIC_KEY in os.environ:
        frontend[PUBLIC_KEY] = os.environ[PUBLIC_KEY]
    checks = {}

    def validate(name, operation):
        try:
            operation()
            checks[name] = 'ok'
        except Exception:
            checks[name] = 'missing_or_invalid'

    def check_hmac():
        if len(config.get('PLAY_ACCOUNT_HMAC_KEY', '')) < 32:
            raise ValueError('HMAC key missing')

    def check_public():
        supplied = serialization.load_pem_public_key(frontend.get(PUBLIC_KEY, '').replace('\\n', '\n').encode())
        if supplied.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
                ) != public_pem(private_key(config.get('PRO_OFFLINE_PRIVATE_KEY', ''))).encode():
            raise ValueError('Public/private key mismatch')

    validate('PLAY_ACCOUNT_HMAC_KEY', check_hmac)
    validate('PLAY_TOKEN_ENCRYPTION_KEY', lambda: Fernet(config.get('PLAY_TOKEN_ENCRYPTION_KEY', '').encode()))
    validate('PRO_OFFLINE_PRIVATE_KEY', lambda: private_key(config.get('PRO_OFFLINE_PRIVATE_KEY', '')))
    validate('PLAY_SERVICE_ACCOUNT_JSON', lambda: credentials(config.get('PLAY_SERVICE_ACCOUNT_JSON', '')))
    validate(PUBLIC_KEY, check_public)
    checkout_ready = all(value == 'ok' for value in checks.values())
    for prefix, path in [('PLAY_RTDN', '/api/billing/google-play/rtdn'), ('PLAY_SCHEDULER', '/api/billing/reconcile')]:
        def check_callback(prefix=prefix, path=path):
            audience = config.get(f'{prefix}_AUDIENCE', '')
            if not audience.endswith(path):
                raise ValueError('Invalid callback audience')
            backend_url(audience[:-len(path)])
            if not re.fullmatch(r'[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com',
                                config.get(f'{prefix}_SERVICE_ACCOUNT_EMAIL', '')):
                raise ValueError('Invalid callback service account')
        validate(prefix, check_callback)
    callbacks_ready = all(checks[prefix] == 'ok' for prefix in ('PLAY_RTDN', 'PLAY_SCHEDULER'))
    local_ready = checkout_ready and callbacks_ready
    result = {'local_config_ready': local_ready,
              'checkout_config_ready': checkout_ready,
              'background_callback_config_ready': callbacks_ready,
              'validation_scope': 'checkout_only' if checkout_only else 'full',
              'required_config_ready': checkout_ready if checkout_only else local_ready,
              'checkout_enabled': config.get('PLAY_BILLING_ENABLED', '').lower() == 'true',
              'checks': checks, 'google_access_verified': False}
    if checks['PLAY_SERVICE_ACCOUNT_JSON'] == 'ok':
        info = json.loads(config['PLAY_SERVICE_ACCOUNT_JSON'])
        result['verifier_project_id'] = info['project_id']
        result['verifier_service_account_email'] = info['client_email']
    if online and result['required_config_ready']:
        result.update(check_google(config))
    elif online:
        result['online_check'] = 'skipped_until_local_config_ready'
    return result


def check_google(config):
    """Read only product/offer endpoints; no tokens, transactions or Cloud writes."""
    base = f'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{PACKAGE}/subscriptions/{PRODUCT}'
    try:
        account = credentials(config['PLAY_SERVICE_ACCOUNT_JSON'])
        with AuthorizedSession(account) as session:
            response = session.get(base, timeout=20)
            if response.status_code != 200:
                # Expose only documented reason codes, never provider bodies,
                # auth exceptions, access tokens, or private key values.
                try:
                    error = response.json().get('error', {})
                    reasons = [item.get('reason') for item in error.get('errors', [])]
                    reasons += [item.get('reason') for item in error.get('details', [])
                                if item.get('@type', '').endswith('ErrorInfo')]
                except (ValueError, AttributeError, TypeError):
                    reasons = []
                allowed = {'SERVICE_DISABLED', 'accessNotConfigured', 'PERMISSION_DENIED',
                           'permissionDenied', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'}
                reasons = sorted({reason for reason in reasons if isinstance(reason, str) and reason in allowed})
                result = {'google_access_verified': False, 'google_http_status': response.status_code,
                          'google_error_reasons': reasons,
                          'online_check': 'check_api_enabled_and_play_console_permissions'}
                if {'SERVICE_DISABLED', 'accessNotConfigured'}.intersection(reasons):
                    result.update(online_check='enable_androidpublisher_api_in_verifier_project',
                                  api_enable_url='https://console.cloud.google.com/apis/library/'
                                  f'androidpublisher.googleapis.com?project={account.project_id}')
                return result
            product = response.json()
            plans = {item['basePlanId']: item for item in product.get('basePlans', [])}
            states = {}
            for plan, offer in PLANS.items():
                item = plans.get(plan, {})
                region = next((r for r in item.get('regionalConfigs', []) if r.get('regionCode') == 'ID'), {})
                offer_response = session.get(f'{base}/basePlans/{plan}/offers/{offer}', timeout=20)
                offer_info = offer_response.json() if offer_response.status_code == 200 else {}
                phases = offer_info.get('phases', [])
                first_phase = phases[0] if phases else {}
                trial = (first_phase.get('duration') == 'P3D' and first_phase.get('recurrenceCount') == 1
                         and any(r.get('regionCode') == 'ID' and 'free' in r
                                 for r in first_phase.get('regionalConfigs', [])))
                states[plan] = {'base_plan_state': item.get('state', 'missing'),
                                'billing_period': item.get('autoRenewingBasePlanType', {}).get('billingPeriodDuration'),
                                'indonesia_available': bool(region.get('newSubscriberAvailability')),
                                'trial_offer_state': offer_info.get('state', 'missing'), 'trial_3_days': trial}
            ready = all(item['base_plan_state'] == 'ACTIVE' and item['indonesia_available']
                        and item['trial_offer_state'] == 'ACTIVE' and item['trial_3_days']
                        and item['billing_period'] == ('P1M' if plan == 'monthly' else 'P1Y')
                        for plan, item in states.items())
            return {'google_access_verified': True, 'products_ready': ready, 'plans': states,
                    'online_check': 'read_only_completed',
                    'note': 'Catalog access does not prove purchase-verification/acknowledgement permissions; test a license purchase.'}
    except Exception:
        return {'google_access_verified': False, 'online_check': 'authentication_or_network_failed'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    setup = commands.add_parser('prepare', help='Generate missing keys and configure local environment files.')
    setup.add_argument('--project-id', required=True, help='Project hosting RTDN/Scheduler; verifier project comes from JSON.')
    setup.add_argument('--backend-url', required=True)
    setup.add_argument('--service-account', type=Path)
    inspect = commands.add_parser('check', help='Report readiness without displaying secret values.')
    inspect.add_argument('--online', action='store_true', help='Read product/offer configuration from Google Play.')
    inspect.add_argument('--checkout-only', action='store_true',
                         help='Validate checkout prerequisites only; RTDN/Scheduler remain unverified. '
                              'Does not enable checkout or make purchases free.')
    args = parser.parse_args()
    try:
        if args.command == 'prepare':
            result = prepare(ROOT, args.project_id, args.backend_url, args.service_account)
            code = 0
        else:
            result = check(ROOT, args.online, args.checkout_only)
            code = 0 if result['required_config_ready'] and (not args.online or result.get('products_ready')) else 2
        print(json.dumps(result, indent=2))
        return code
    except Exception:
        # Credential parser exceptions can contain private values. Never print them.
        print(json.dumps({'prepared': False, 'error': 'Invalid configuration, conflicting keys, or unreadable file. Existing keys are not rotated automatically.'}))
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
