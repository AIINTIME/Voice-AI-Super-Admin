from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from app.modules.tenants.schemas import TenantStatus

# The rules of the Agent Config limits. The database checks hold the same numbers (migration t5b1d7f9a263).
# The screen reads them from the GET answer, so the numbers are written here only.
AGENTS_MIN, AGENTS_MAX, AGENTS_DEFAULT = 1, 100, 50
VERSIONS_MIN, VERSIONS_MAX, VERSIONS_DEFAULT = 1, 100, 50


class LimitRule(BaseModel):
    min: int
    max: int
    default: int
    presets: list[int]


class AgentLimits(BaseModel):
    agents: LimitRule
    versions: LimitRule


def limits() -> AgentLimits:
    return AgentLimits(
        agents=LimitRule(min=AGENTS_MIN, max=AGENTS_MAX, default=AGENTS_DEFAULT, presets=[5, 10, 25, 50, 100]),
        versions=LimitRule(min=VERSIONS_MIN, max=VERSIONS_MAX, default=VERSIONS_DEFAULT, presets=[3, 5, 10, 20, 50, 100]),
    )


class AgentConfigOut(BaseModel):
    tenant_id: str
    tenant_status: TenantStatus
    # False when the tenant has no row yet. The values are then the defaults.
    configured: bool
    max_agents: int
    max_versions_per_agent: int
    limits: AgentLimits


class AgentConfigSave(BaseModel):
    """The whole state of the screen. strict=True: a whole number only (12.5, "12" and true are refused)."""

    model_config = ConfigDict(extra="forbid")

    max_agents: Annotated[int, Field(strict=True, ge=AGENTS_MIN, le=AGENTS_MAX)]
    max_versions_per_agent: Annotated[int, Field(strict=True, ge=VERSIONS_MIN, le=VERSIONS_MAX)]
