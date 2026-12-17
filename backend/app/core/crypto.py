"""AES-256-GCM encryption for secrets that must be read back later, such as LLM provider API keys.

    ciphertext, nonce = encrypt_secret("sk-...", aad=str(provider_id))
    plain = decrypt_secret(ciphertext, nonce, aad=str(provider_id))

- One fixed master key from LLM_KEY_ENCRYPTION_KEY (base64 of 32 bytes). It is never stored in the database.
- Telephony carrier credentials use their own key, TELEPHONY_ENCRYPTION_KEY, through encrypt_telephony_secret / decrypt_telephony_secret.
  Same cipher and format, different key: a ciphertext made with one key cannot be opened with the other.
- A new random 12-byte nonce for every encryption. The nonce is not secret: store it next to the ciphertext.
- `aad` (associated data) is bound into the tag. Use the row id, so a ciphertext copied to another row fails to decrypt.
- No key versioning, by design for this phase. Losing the master key means stored keys must be entered again.
- Never log plaintext, ciphertext or the master key.
"""

import base64
import binascii
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.core.config import settings

KEY_BYTES = 32
NONCE_BYTES = 12


class CryptoError(Exception):
    """Encryption or decryption failed. The message never contains secret material."""


def generate_master_key() -> str:
    """A new master key, ready for LLM_KEY_ENCRYPTION_KEY. Run once, store it in the secret store."""
    return base64.b64encode(os.urandom(KEY_BYTES)).decode("ascii")


def _key_from(raw: str, name: str) -> bytes:
    """Decode one base64 master key setting. `name` is the environment variable, used only in the error text."""
    raw = raw.strip()
    if not raw:
        raise CryptoError(f"{name} is not set")
    try:
        key = base64.b64decode(raw, validate=True)
    except (binascii.Error, ValueError):
        raise CryptoError(f"{name} is not valid base64") from None
    if len(key) != KEY_BYTES:
        raise CryptoError(f"{name} must decode to exactly 32 bytes")
    return key


def _master_key() -> bytes:
    return _key_from(settings.llm_key_encryption_key, "LLM_KEY_ENCRYPTION_KEY")


def _telephony_key() -> bytes:
    return _key_from(settings.telephony_encryption_key, "TELEPHONY_ENCRYPTION_KEY")


def _seal(key: bytes, plaintext: str, aad: str) -> tuple[bytes, bytes]:
    if not plaintext:
        raise CryptoError("Nothing to encrypt")
    nonce = os.urandom(NONCE_BYTES)
    return AESGCM(key).encrypt(nonce, plaintext.encode("utf-8"), aad.encode("utf-8")), nonce


def _open(key: bytes, ciphertext: bytes, nonce: bytes, aad: str) -> str:
    try:
        return AESGCM(key).decrypt(bytes(nonce), bytes(ciphertext), aad.encode("utf-8")).decode("utf-8")
    except (InvalidTag, ValueError):
        # Wrong master key, wrong row, or tampered data. Do not say which.
        raise CryptoError("The stored secret could not be decrypted") from None


def encrypt_secret(plaintext: str, aad: str) -> tuple[bytes, bytes]:
    """Return (ciphertext with tag, nonce) under LLM_KEY_ENCRYPTION_KEY. A fresh nonce is drawn on every call."""
    return _seal(_master_key(), plaintext, aad)


def decrypt_secret(ciphertext: bytes, nonce: bytes, aad: str) -> str:
    return _open(_master_key(), ciphertext, nonce, aad)


def encrypt_telephony_secret(plaintext: str, aad: str) -> tuple[bytes, bytes]:
    """Same as encrypt_secret, under TELEPHONY_ENCRYPTION_KEY. For carrier credentials only."""
    return _seal(_telephony_key(), plaintext, aad)


def decrypt_telephony_secret(ciphertext: bytes, nonce: bytes, aad: str) -> str:
    return _open(_telephony_key(), ciphertext, nonce, aad)


# ---------------------------------------------------------------------------------------------- personal data (PII), per tenant
# Support ticket chat and S3 file keys. They use PII_ENCRYPTION_MASTER_KEY, never LLM_KEY_ENCRYPTION_KEY.
# A key is derived for each tenant: HKDF-SHA256(master key, info = "hi-hello:pii:<tenant_id>"), 32 bytes. The Hi and Hello app must derive
# it the same way. Data of one tenant cannot be opened with the key of another, even by mistake.
PII_INFO_PREFIX = "hi-hello:pii:"


def _pii_master_key() -> bytes:
    raw = settings.pii_encryption_master_key.strip()
    if not raw:
        raise CryptoError("PII_ENCRYPTION_MASTER_KEY is not set")
    try:
        # urlsafe_b64decode also accepts standard base64 ("+" and "/"), so either spelling of the key works.
        key = base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))
    except (binascii.Error, ValueError):
        raise CryptoError("PII_ENCRYPTION_MASTER_KEY is not valid base64") from None
    if len(key) != KEY_BYTES:
        raise CryptoError("PII_ENCRYPTION_MASTER_KEY must decode to exactly 32 bytes")
    return key


def _tenant_key(tenant_id: str) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=KEY_BYTES, salt=None, info=(PII_INFO_PREFIX + str(tenant_id)).encode("utf-8")).derive(_pii_master_key())


def encrypt_for_tenant(plaintext: str, tenant_id: str, aad: str) -> tuple[bytes, bytes]:
    """Return (ciphertext with tag, nonce) under the tenant's own key. A fresh nonce is drawn on every call."""
    if not plaintext:
        raise CryptoError("Nothing to encrypt")
    nonce = os.urandom(NONCE_BYTES)
    return AESGCM(_tenant_key(tenant_id)).encrypt(nonce, plaintext.encode("utf-8"), aad.encode("utf-8")), nonce


def decrypt_for_tenant(ciphertext: bytes, nonce: bytes, tenant_id: str, aad: str) -> str:
    try:
        return AESGCM(_tenant_key(tenant_id)).decrypt(bytes(nonce), bytes(ciphertext), aad.encode("utf-8")).decode("utf-8")
    except (InvalidTag, ValueError):
        # Wrong master key, wrong tenant, wrong row, or tampered data. Do not say which.
        raise CryptoError("The stored data could not be decrypted") from None
