"""Unit tests for Firebase Google identity validation without network access."""

from __future__ import annotations

import pytest
from firebase_admin import auth as firebase_admin_auth

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import firebase_auth
from firebase_auth import FirebaseAuthError, verify_google_id_token


def _patch_verifier(monkeypatch, claims: dict):
    monkeypatch.setattr(firebase_auth, '_firebase_app', lambda: object())
    monkeypatch.setattr(firebase_admin_auth, 'verify_id_token', lambda _token, app: claims)


def test_google_token_returns_only_trusted_identity(monkeypatch):
    _patch_verifier(monkeypatch, {
        'uid': 'firebase-user-1',
        'email': 'User@example.com',
        'name': 'User Azam',
        'email_verified': True,
        'firebase': {'sign_in_provider': 'google.com'},
    })

    assert verify_google_id_token('firebase-token') == {
        'uid': 'firebase-user-1',
        'email': 'user@example.com',
        'name': 'User Azam',
    }


@pytest.mark.parametrize('claims', [
    {'uid': 'uid', 'email': 'user@example.com', 'email_verified': True, 'firebase': {'sign_in_provider': 'password'}},
    {'uid': 'uid', 'email': 'user@example.com', 'email_verified': False, 'firebase': {'sign_in_provider': 'google.com'}},
])
def test_non_google_or_unverified_identity_is_rejected(monkeypatch, claims):
    _patch_verifier(monkeypatch, claims)

    with pytest.raises(FirebaseAuthError, match='Akun Google belum dapat diverifikasi'):
        verify_google_id_token('firebase-token')


def test_empty_token_is_rejected_before_verification():
    with pytest.raises(FirebaseAuthError, match='Token login Google tidak valid'):
        verify_google_id_token('')
