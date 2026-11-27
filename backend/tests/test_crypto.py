"""AES-256-GCM helper (spec tests 15 and 16) and the key setting."""

import base64
import dataclasses

import pytest

from app.core import crypto
from app.core.crypto import CryptoError, NONCE_BYTES, decrypt_secret, encrypt_secret

PLAIN = "sk-live-0123456789abcdef"


def test_round_trip():
    ciphertext, nonce = encrypt_secret(PLAIN, aad="row-1")
    assert decrypt_secret(ciphertext, nonce, aad="row-1") == PLAIN


def test_ciphertext_does_not_contain_plaintext():
    ciphertext, _ = encrypt_secret(PLAIN, aad="row-1")
    assert PLAIN.encode() not in ciphertext
    assert len(ciphertext) == len(PLAIN) + 16  # GCM tag


def test_every_encryption_uses_a_new_random_nonce():
    pairs = [encrypt_secret(PLAIN, aad="row-1") for _ in range(200)]
    nonces = {n for _, n in pairs}
    assert len(nonces) == 200
    assert all(len(n) == NONCE_BYTES for n in nonces)
    # Same input, different output, because the nonce differs.
    assert len({c for c, _ in pairs}) == 200


def test_ciphertext_cannot_be_moved_to_another_row():
    ciphertext, nonce = encrypt_secret(PLAIN, aad="row-1")
    with pytest.raises(CryptoError):
        decrypt_secret(ciphertext, nonce, aad="row-2")


def test_tampering_is_detected():
    ciphertext, nonce = encrypt_secret(PLAIN, aad="row-1")
    tampered = bytes([ciphertext[0] ^ 1]) + ciphertext[1:]
    with pytest.raises(CryptoError):
        decrypt_secret(tampered, nonce, aad="row-1")


def test_wrong_master_key_cannot_decrypt(monkeypatch):
    ciphertext, nonce = encrypt_secret(PLAIN, aad="row-1")
    other = base64.b64encode(bytes(reversed(range(32)))).decode()
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=other))
    with pytest.raises(CryptoError) as error:
        decrypt_secret(ciphertext, nonce, aad="row-1")
    assert PLAIN not in str(error.value)


@pytest.mark.parametrize("bad", ["", "not base64 !!", base64.b64encode(b"short").decode()])
def test_bad_master_key_is_refused(monkeypatch, bad):
    monkeypatch.setattr(crypto, "settings", dataclasses.replace(crypto.settings, llm_key_encryption_key=bad))
    with pytest.raises(CryptoError):
        encrypt_secret(PLAIN, aad="row-1")


def test_generated_master_key_is_32_bytes():
    assert len(base64.b64decode(crypto.generate_master_key())) == 32


def test_empty_secret_is_refused():
    with pytest.raises(CryptoError):
        encrypt_secret("", aad="row-1")
