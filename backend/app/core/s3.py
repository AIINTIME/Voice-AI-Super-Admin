"""The private S3 bucket that holds support ticket attachments.

- The keys come from AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, the bucket from AWS_S3_BUCKET, the region from AWS_REGION (default us-east-1).
- The bucket stays private. A browser never gets a permanent link: it gets a presigned GET link that stops working after a short time.
- Nothing here logs a key, a link or a file name.
"""

from functools import lru_cache

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import settings

PRESIGNED_SECONDS = 15 * 60


class StorageError(Exception):
    """The bucket could not be reached or refused the request. The message never contains a key, a link or a file name."""


def is_configured() -> bool:
    return bool(settings.aws_access_key_id and settings.aws_secret_access_key and settings.aws_s3_bucket)


@lru_cache(maxsize=1)
def _client():
    if not is_configured():
        raise StorageError("The attachment storage is not set up (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET)")
    return boto3.client(
        "s3",
        region_name=settings.aws_region,
        aws_access_key_id=settings.aws_access_key_id,
        aws_secret_access_key=settings.aws_secret_access_key,
        # Signature v4 is needed for presigned links in every region, and for server-side encryption headers.
        config=Config(signature_version="s3v4", retries={"max_attempts": 3, "mode": "standard"}, connect_timeout=5, read_timeout=30),
    )


def put_object(key: str, body: bytes, content_type: str) -> None:
    """Store one file. Server-side encryption is asked for on every upload."""
    try:
        _client().put_object(Bucket=settings.aws_s3_bucket, Key=key, Body=body, ContentType=content_type, ServerSideEncryption="AES256")
    except (BotoCoreError, ClientError):
        raise StorageError("The attachment could not be stored") from None


def delete_objects(keys: list[str]) -> None:
    """Remove files that were stored by a request that then failed. Best effort: it never raises, so the original error is the one reported."""
    if not keys:
        return
    try:
        _client().delete_objects(Bucket=settings.aws_s3_bucket, Delete={"Objects": [{"Key": k} for k in keys], "Quiet": True})
    except (BotoCoreError, ClientError, StorageError):
        pass


def presigned_get_url(key: str, filename: str | None = None, expires: int = PRESIGNED_SECONDS) -> str:
    """A link to one private file that works for `expires` seconds. Made on demand, never stored."""
    params = {"Bucket": settings.aws_s3_bucket, "Key": key}
    if filename:
        # Keeps the original name when the file is saved, and stops the browser from treating it as a page.
        safe = filename.replace('"', "").replace("\\", "").replace("\r", "").replace("\n", "")
        params["ResponseContentDisposition"] = f'inline; filename="{safe}"'
    try:
        return _client().generate_presigned_url("get_object", Params=params, ExpiresIn=expires)
    except (BotoCoreError, ClientError):
        raise StorageError("A download link could not be made") from None
