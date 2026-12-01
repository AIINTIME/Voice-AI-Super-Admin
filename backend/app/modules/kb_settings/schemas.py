from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.modules.tenants.schemas import TenantStatus

# The rules of the Knowledge Base limits. The database checks hold the same numbers (migration a4f1c8e2b937).
# The screen reads them from the GET answer, so the numbers are written here only.
FILE_MB_MIN, FILE_MB_MAX, FILE_MB_DEFAULT = 5, 25, 20
FILES_MIN, FILES_MAX, FILES_DEFAULT = 5, 15, 10
DEFAULT_STATUS = "disabled"

KbStatus = Literal["enabled", "disabled"]


class LimitRule(BaseModel):
    min: int
    max: int
    default: int
    presets: list[int]


class KbLimits(BaseModel):
    file_mb: LimitRule
    files: LimitRule


def limits() -> KbLimits:
    return KbLimits(
        file_mb=LimitRule(min=FILE_MB_MIN, max=FILE_MB_MAX, default=FILE_MB_DEFAULT, presets=[5, 10, 15, 20, 25]),
        files=LimitRule(min=FILES_MIN, max=FILES_MAX, default=FILES_DEFAULT, presets=[5, 10, 15]),
    )


class KbSettingsOut(BaseModel):
    tenant_id: str
    tenant_status: TenantStatus
    # False when the tenant has no row yet. The values are then the defaults and the status is disabled.
    configured: bool
    status: KbStatus
    max_file_size_mb: int
    max_number_of_files: int
    limits: KbLimits


class KbSettingsSave(BaseModel):
    """The whole state of the screen. strict=True: a whole number only (12.5, "12" and true are refused)."""

    model_config = ConfigDict(extra="forbid")

    status: KbStatus
    max_file_size_mb: Annotated[int, Field(strict=True, ge=FILE_MB_MIN, le=FILE_MB_MAX)]
    max_number_of_files: Annotated[int, Field(strict=True, ge=FILES_MIN, le=FILES_MAX)]
