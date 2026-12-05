"""The items the Super Admin can set to Edit or View for a tenant, below the module level.

The chain is: module (a row of `pages`, level in sa_tenant_page_access) > sub-page > tab or action. A child can never be higher
than its parent: the level that applies is the lowest on the chain. Edit is the default everywhere, so only View is stored
(sa_tenant_access_caps: a row means View, no row means no cap).

This list is plain data. The tenant app keeps the same list (backend/app/models/catalogue.py there) and a test in each repo holds
the same literal key list, so a change on one side fails a test on the other when the copy is forgotten.

Control stops at the tab. There is no item for a single setting inside a tab: a tab at View locks everything in it.
"""

from dataclasses import dataclass

LEVEL_VIEW = "view"
LEVEL_EDIT = "edit"
LEVELS = (LEVEL_VIEW, LEVEL_EDIT)
_RANK = {LEVEL_VIEW: 1, LEVEL_EDIT: 2}

KIND_MODULE = "module"
KIND_SUB_PAGE = "sub_page"
KIND_TAB = "tab"
KIND_ACTION = "action"


@dataclass(frozen=True)
class CapItem:
    key: str
    name: str
    kind: str  # sub_page | tab | action
    parent: str  # the page key (for a sub-page) or the sub-page key (for a tab or action)


AGENT_STUDIO = "agent_studio"
AGENTS = "agent_studio.agents"

CAP_ITEMS: tuple[CapItem, ...] = (
    CapItem("agent_studio.agents", "Agents", KIND_SUB_PAGE, AGENT_STUDIO),
    CapItem("agent_studio.tools", "Tools", KIND_SUB_PAGE, AGENT_STUDIO),
    CapItem("agent_studio.knowledge_base", "Knowledge Base", KIND_SUB_PAGE, AGENT_STUDIO),
    CapItem("agent_studio.regression_tests", "Regression Tests", KIND_SUB_PAGE, AGENT_STUDIO),
    CapItem("agent_studio.agents.tab.basic_settings", "Basic Settings", KIND_TAB, AGENTS),
    CapItem("agent_studio.agents.tab.voice_models", "Voice & Models", KIND_TAB, AGENTS),
    CapItem("agent_studio.agents.tab.tools", "Tools", KIND_TAB, AGENTS),
    CapItem("agent_studio.agents.tab.transfers", "Transfers", KIND_TAB, AGENTS),
    CapItem("agent_studio.agents.tab.advanced_settings", "Advanced Settings", KIND_TAB, AGENTS),
    CapItem("agent_studio.agents.tab.background_audio", "Background Audio", KIND_TAB, AGENTS),
    CapItem("agent_studio.agents.tab.post_call_analysis", "Post-Call Analysis", KIND_TAB, AGENTS),
    CapItem("agent_studio.agents.tab.advanced_analytics", "Advanced Analytics", KIND_TAB, AGENTS),
    CapItem("agent_studio.agents.action.test_agent", "Test Agent", KIND_ACTION, AGENTS),
    CapItem("agent_studio.agents.action.publish", "Publish and Unpublish", KIND_ACTION, AGENTS),
    CapItem("agent_studio.agents.action.revert_version", "Revert to a version", KIND_ACTION, AGENTS),
)

ITEM_BY_KEY: dict[str, CapItem] = {item.key: item for item in CAP_ITEMS}


def items_of_page(page_key: str) -> list[CapItem]:
    """Every item under a module, in display order (sub-pages first, then the tabs and actions)."""
    keys = {page_key}
    out: list[CapItem] = []
    for item in CAP_ITEMS:
        if item.parent in keys:
            out.append(item)
            keys.add(item.key)
    return out


def page_of(item_key: str) -> str:
    """The module a key belongs to ('agent_studio.agents.tab.tools' -> 'agent_studio')."""
    return item_key.split(".", 1)[0]


def lowest(*levels: str) -> str:
    """The lowest of the given levels. View is below Edit."""
    return min(levels, key=lambda lv: _RANK[lv])
