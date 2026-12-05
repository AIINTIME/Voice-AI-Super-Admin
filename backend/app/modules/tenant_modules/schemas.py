from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.modules.tenants.schemas import TenantStatus

Level = Literal["view", "edit"]


class ItemOut(BaseModel):
    """One sub-page, tab or action under a module, and the level set for it."""

    key: str
    name: str
    kind: Literal["sub_page", "tab", "action"]
    parent: str  # the module key (for a sub-page) or the sub-page key (for a tab or action)
    level: Level  # the level saved for this item itself. Edit means no cap.
    effective: Level  # what the tenant really gets: the lowest level on the chain from the module down to this item


class PageOut(BaseModel):
    """One page of the tenant app and whether this tenant has it."""

    key: str
    name: str
    enabled: bool
    level: Level = "edit"  # the module level. Only meaningful while enabled.
    items: list[ItemOut] = []


class ModulesOut(BaseModel):
    tenant_id: str
    tenant_status: TenantStatus
    has_admin: bool
    pages: list[PageOut]


class ModulesSaveRequest(BaseModel):
    """What to change, by key. Keys not named stay as they are.

    enabled: pages to switch on (true) or off (false), by page key.
    levels: the level for a module (page key), a sub-page or a tab or action. Edit removes the cap on an item.
    """

    enabled: dict[str, bool] = Field(default_factory=dict)
    levels: dict[str, Level] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _something_to_save(self):
        if not self.enabled and not self.levels:
            raise ValueError("Nothing to save")
        return self
