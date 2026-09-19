"""Iteration 8 backend tests — profile photo upload, profile rename, and new settings fields
(language, sunnah_reminders).

Covers:
- Guest auth still returns token.
- GET /api/settings default language='id', sunnah_reminders=[].
- PUT /api/settings persists language='en' + sunnah_reminders=['tahajud','dhuha']; invalid language -> 422.
- Guest profile mutations are rejected until the account is linked to Google.
- Linked-account profile mutations are covered by the deployed auth integration tests.
"""

from __future__ import annotations

import io
import os
import struct
import zlib

import pytest
import requests


BASE_URL = (os.environ.get("EXPO_BACKEND_URL")
            or os.environ.get("EXPO_PUBLIC_BACKEND_URL")
            or "https://prayer-reminder-app-14.preview.emergentagent.com").rstrip("/")


def _tiny_png() -> bytes:
    """Build a valid 1x1 opaque red PNG in-process (no filesystem needed)."""
    sig = b"\x89PNG\r\n\x1a\n"

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)  # 1x1, 8bpc RGB
    raw = b"\x00\xff\x00\x00"  # filter byte + one RGB pixel
    idat = zlib.compress(raw, 9)
    return sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


@pytest.fixture(scope="session")
def base_url() -> str:
    return BASE_URL


def _guest(base_url: str):
    r = requests.post(f"{base_url}/api/auth/guest", timeout=15)
    assert r.status_code == 200, r.text[:200]
    return r.json()["session_token"]


@pytest.fixture
def token(base_url: str):
    return _guest(base_url)


def _auth(t: str) -> dict:
    return {"Authorization": f"Bearer {t}"}


# ---- Settings: new fields --------------------------------------------------

def test_settings_default_language_and_sunnah(base_url, token):
    r = requests.get(f"{base_url}/api/settings", headers=_auth(token), timeout=15)
    assert r.status_code == 200, r.text[:200]
    body = r.json()
    assert body["language"] == "id"
    assert body["sunnah_reminders"] == []


def test_settings_update_language_and_sunnah(base_url, token):
    current = requests.get(f"{base_url}/api/settings", headers=_auth(token), timeout=15).json()
    current["language"] = "en"
    current["sunnah_reminders"] = ["tahajud", "dhuha"]
    r = requests.put(f"{base_url}/api/settings", json=current, headers=_auth(token), timeout=15)
    assert r.status_code == 200, r.text[:200]
    body = r.json()
    assert body["language"] == "en"
    assert sorted(body["sunnah_reminders"]) == ["dhuha", "tahajud"]

    # Verify persistence via GET
    verify = requests.get(f"{base_url}/api/settings", headers=_auth(token), timeout=15).json()
    assert verify["language"] == "en"
    assert sorted(verify["sunnah_reminders"]) == ["dhuha", "tahajud"]


def test_settings_invalid_language_returns_422(base_url, token):
    current = requests.get(f"{base_url}/api/settings", headers=_auth(token), timeout=15).json()
    current["language"] = "fr"
    r = requests.put(f"{base_url}/api/settings", json=current, headers=_auth(token), timeout=15)
    assert r.status_code == 422
    assert isinstance(r.json().get("detail"), str)


# ---- Profile: rename -------------------------------------------------------

def test_guest_profile_rename_requires_google(base_url, token):
    r = requests.put(f"{base_url}/api/profile", json={"name": "Tester"}, headers=_auth(token), timeout=15)
    assert r.status_code == 403, r.text[:200]


# ---- Profile: photo upload + serve ----------------------------------------

def test_guest_photo_upload_requires_google(base_url, token):
    png = _tiny_png()

    # Upload PNG
    r = requests.post(
        f"{base_url}/api/profile/photo",
        headers=_auth(token),
        files={"file": ("p.png", io.BytesIO(png), "image/png")},
        timeout=30,
    )
    assert r.status_code == 403, r.text[:200]


def test_guest_photo_upload_is_rejected_before_mime_validation(base_url, token):
    r = requests.post(
        f"{base_url}/api/profile/photo",
        headers=_auth(token),
        files={"file": ("hi.txt", io.BytesIO(b"hello"), "text/plain")},
        timeout=15,
    )
    assert r.status_code == 403
    assert isinstance(r.json().get("detail"), str)
