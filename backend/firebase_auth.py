"""Firebase Authentication helpers used by the Azam API.

The Firebase Admin SDK is intentionally imported lazily. This keeps the API
health and guest-login paths importable while a local environment is being
configured, and gives callers a clear configuration error for Google login.
"""

from __future__ import annotations

import os
from typing import Any


class FirebaseAuthError(Exception):
    """Raised when Firebase configuration or token verification fails."""


def _firebase_app():
    try:
        import firebase_admin
        from firebase_admin import credentials
    except ImportError as exc:  # pragma: no cover - requirements installs this
        raise FirebaseAuthError('Layanan login Google belum dikonfigurasi di server.') from exc

    project_id = os.environ.get('FIREBASE_PROJECT_ID', '').strip()
    client_email = os.environ.get('FIREBASE_CLIENT_EMAIL', '').strip()
    private_key = os.environ.get('FIREBASE_PRIVATE_KEY', '').replace('\\n', '\n').strip()
    if not project_id or not client_email or not private_key:
        raise FirebaseAuthError('Layanan login Google belum dikonfigurasi di server.')

    try:
        return firebase_admin.get_app()
    except ValueError:
        try:
            return firebase_admin.initialize_app(
                credentials.Certificate({
                    'type': 'service_account',
                    'project_id': project_id,
                    'client_email': client_email,
                    'private_key': private_key,
                    'token_uri': 'https://oauth2.googleapis.com/token',
                }),
                {'projectId': project_id},
            )
        except Exception as exc:
            raise FirebaseAuthError('Layanan login Google belum dikonfigurasi di server.') from exc


def verify_google_id_token(id_token: str) -> dict[str, Any]:
    """Verify a Firebase ID token and return trusted Google identity claims."""

    if not id_token or len(id_token) > 16_384:
        raise FirebaseAuthError('Token login Google tidak valid.')

    try:
        from firebase_admin import auth

        decoded = auth.verify_id_token(id_token, app=_firebase_app())
    except FirebaseAuthError:
        raise
    except Exception as exc:
        raise FirebaseAuthError('Login Google kedaluwarsa atau tidak valid.') from exc

    provider = (decoded.get('firebase') or {}).get('sign_in_provider')
    uid = str(decoded.get('uid') or decoded.get('sub') or '').strip()
    email = str(decoded.get('email') or '').strip().lower()
    name = str(decoded.get('name') or '').strip()

    if provider != 'google.com' or not uid or not email or decoded.get('email_verified') is not True:
        raise FirebaseAuthError('Akun Google belum dapat diverifikasi.')

    return {'uid': uid, 'email': email, 'name': name or 'Sahabat Azam'}
