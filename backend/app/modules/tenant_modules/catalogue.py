"""The items the Super Admin can set to Edit or View for a tenant, below the module level. Read from the database.

The chain is three levels of rows, each with an id and a foreign key to its parent:

    pages (a module)  >  sub_pages  >  sa_access_items (a tab or an action)

The module level is saved in sa_tenant_page_access. A sub-page, tab or action at View is a row in sa_tenant_access_caps that points at
the sub-page's id or the item's id. A child can never be higher than its parent: the level that applies is the lowest on the chain.
Edit is the default everywhere, so only View is stored (a row means View, no row means no cap).

Adding a tab or a button is adding a row to sa_access_items (a migration with one insert). It then appears on the Enable Modules
screen by itself. The tenant app must also say what the new item guards (backend/app/models/agent_tabs.py there), or a View cap on
it changes nothing.

Control stops at the tab. There is no item for a single setting inside a tab: a tab at View locks everything in it.
"""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

LEVEL_VIEW = "view"
LEVEL_EDIT = "edit"
LEVELS = (LEVEL_VIEW, LEVEL_EDIT)
_RANK = {LEVEL_VIEW: 1, LEVEL_EDIT: 2}

KIND_MODULE = "module"
KIND_SUB_PAGE = "sub_page"
KIND_TAB = "tab"
KIND_ACTION = "action"

# The modules the Super Admin gets sub-page, tab and action controls for. Agent Studio only, for now. A module is added here when
# its sub-pages and items are ready to be controlled.
CAP_PAGES = ("agent_studio",)


@dataclass(frozen=True)
class CapItem:
    key: str
    name: str
    kind: str  # sub_page | tab | action
    parent: str  # the page key (for a sub-page) or the sub-page key (for a tab or action)
    id: UUID | None = None  # the row id: in sub_pages for a sub-page, in sa_access_items for a tab or action


class Catalogue:
    """The sub-pages and the active tabs and actions, as the database holds them right now."""

    def __init__(self, items: list[CapItem]):
        self.items = tuple(items)
        self.by_key: dict[str, CapItem] = {i.key: i for i in items}

    def __contains__(self, key: str) -> bool:
        return key in self.by_key

    def items_of_page(self, page_key: str) -> list[CapItem]:
        """Every item under a module, in display order (sub-pages first, then the tabs and actions)."""
        keys = {page_key}
        out: list[CapItem] = []
        for item in self.items:
            if item.parent in keys:
                out.append(item)
                keys.add(item.key)
        return out


def load_catalogue(db: Session) -> Catalogue:
    sub_pages = db.execute(
        text(
            "SELECT s.id, s.key, s.name, p.key AS page_key FROM sub_pages s JOIN pages p ON p.id = s.page_id "
            "WHERE p.key = ANY(:pages) AND s.admin_only = false ORDER BY p.sort_order, s.sort_order, s.key"
        ),
        {"pages": list(CAP_PAGES)},
    ).mappings().all()
    items = db.execute(
        text(
            "SELECT i.id, i.key, i.name, i.kind, s.key AS parent FROM sa_access_items i JOIN sub_pages s ON s.id = i.sub_page_id "
            "JOIN pages p ON p.id = s.page_id WHERE i.is_active AND p.key = ANY(:pages) "
            "ORDER BY p.sort_order, s.sort_order, s.key, i.sort_order, i.key"
        ),
        {"pages": list(CAP_PAGES)},
    ).mappings().all()
    out = [CapItem(r["key"], r["name"], KIND_SUB_PAGE, r["page_key"], r["id"]) for r in sub_pages]
    out += [CapItem(r["key"], r["name"], r["kind"], r["parent"], r["id"]) for r in items]
    return Catalogue(out)


def page_of(item_key: str) -> str:
    """The module a key belongs to ('agent_studio.agents.tab.tools' -> 'agent_studio')."""
    return item_key.split(".", 1)[0]


def lowest(*levels: str) -> str:
    """The lowest of the given levels. View is below Edit."""
    return min(levels, key=lambda lv: _RANK[lv])
