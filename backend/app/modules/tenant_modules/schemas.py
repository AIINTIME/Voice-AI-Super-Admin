from pydantic import BaseModel, Field

from app.modules.tenants.schemas import TenantStatus


class PageOut(BaseModel):
    """One page of the tenant app and whether this tenant has it."""

    key: str
    name: str
    enabled: bool


class ModulesOut(BaseModel):
    tenant_id: str
    tenant_status: TenantStatus
    has_admin: bool
    pages: list[PageOut]


class ModulesSaveRequest(BaseModel):
    """The pages to switch on (true) or off (false), by page key. Pages not named stay as they are."""

    enabled: dict[str, bool] = Field(min_length=1)
