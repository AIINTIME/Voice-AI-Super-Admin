"""AES-256-GCM encryption for secrets that must be read back later, such as LLM provider API keys.

    ciphertext, nonce = encrypt_secret("sk-...", aad=str(provider_id))
    plain = decrypt_secret(ciphertext, nonce, aad=str(provider_id))

- One fixed master key from LLM_KEY_ENCRYPTION_KEY (base64 of 32 bytes). It is never stored in the database.
- A new random 12-byte nonce for every encryption. The nonce is not secret: store it next to the ciphertext.
- `aad` (associated data) is bound into the tag. Use the row id, so a ciphertext copied to another row fails to decrypt.
- No key versioning, by design for this phase. Losing the master key means stored keys must be entered again.
- Never log plaintext, ciphertext or the master key.
"""

import base64
import binascii
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import settings

KEY_BYTES = 32
NONCE_BYTES = 12


class CryptoError(Exception):
    """Encryption or decryption failed. The message never contains secret material."""


def generate_master_key() -> str:
    """A new master key, ready for LLM_KEY_ENCRYPTION_KEY. Run once, store it in the secret store."""
    return base64.b64encode(os.urandom(KEY_BYTES)).decode("ascii")


def _master_key() -> bytes:
    raw = settings.llm_key_encryption_key.strip()
    if not raw:
        raise CryptoError("LLM_KEY_ENCRYPTION_KEY is not set")
    try:
        key = base64.b64decode(raw, validate=True)
    except (binascii.Error, ValueError):
        raise CryptoError("LLM_KEY_ENCRYPTION_KEY is not valid base64") from None
    if len(key) != KEY_BYTES:
        raise CryptoError("LLM_KEY_ENCRYPTION_KEY must decode to exactly 32 bytes")
    return key


def encrypt_secret(plaintext: str, aad: str) -> tuple[bytes, bytes]:
    """Return (ciphertext with tag, nonce). A fresh nonce is drawn on every call."""
    if not plaintext:
        raise CryptoError("Nothing to encrypt")
    nonce = os.urandom(NONCE_BYTES)
    ciphertext = AESGCM(_master_key()).encrypt(nonce, plaintext.encode("utf-8"), aad.encode("utf-8"))
    return ciphertext, nonce


def decrypt_secret(ciphertext: bytes, nonce: bytes, aad: str) -> str:
    try:
        return AESGCM(_master_key()).decrypt(bytes(nonce), bytes(ciphertext), aad.encode("utf-8")).decode("utf-8")
    except (InvalidTag, ValueError):
        # Wrong master key, wrong row, or tampered data. Do not say which.
        raise CryptoError("The stored secret could not be decrypted") from None
