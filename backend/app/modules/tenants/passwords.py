"""Password generation and hashing, in the same format the SaaS platform uses.

Stored value: scrypt$16384$8$1$<salt base64>$<hash base64>
scrypt from hashlib, cost N=16384, block size r=8, parallelism p=1, 16-byte random salt, 32-byte output.
The settings travel inside the value, so the SaaS verifier can read them back.
"""

import base64
import hashlib
import hmac
import secrets

SCRYPT_N = 16384
SCRYPT_R = 8
SCRYPT_P = 1
SALT_BYTES = 16
HASH_BYTES = 32

MIN_LENGTH = 8
MAX_LENGTH = 128
GENERATED_LENGTH = 12

# Characters that are easy to misread (l, 1, I, O, 0) are left out so the password can be read out or typed.
_SETS = ("abcdefghijkmnopqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%^&*-_=+?")


def generate_password(length: int = GENERATED_LENGTH) -> str:
    """A random password with a lower case letter, an upper case letter, a number and a symbol."""
    if not MIN_LENGTH <= length <= MAX_LENGTH:
        raise ValueError("Password length is out of range")
    everything = "".join(_SETS)
    chars = [secrets.choice(chars_set) for chars_set in _SETS]
    chars += [secrets.choice(everything) for _ in range(length - len(chars))]
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def hash_password(password: str) -> str:
    if not MIN_LENGTH <= len(password) <= MAX_LENGTH:
        raise ValueError("Password length is out of range")
    salt = secrets.token_bytes(SALT_BYTES)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, dklen=HASH_BYTES)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${base64.b64encode(salt).decode('ascii')}${base64.b64encode(digest).decode('ascii')}"


def verify_password(password: str, stored: str) -> bool:
    """Recompute scrypt with the stored salt and settings. Used by tests to prove the format round trips."""
    try:
        scheme, n, r, p, salt_b64, hash_b64 = stored.split("$")
        if scheme != "scrypt":
            return False
        expected = base64.b64decode(hash_b64)
        digest = hashlib.scrypt(
            password.encode("utf-8"), salt=base64.b64decode(salt_b64), n=int(n), r=int(r), p=int(p), dklen=len(expected)
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest, expected)
