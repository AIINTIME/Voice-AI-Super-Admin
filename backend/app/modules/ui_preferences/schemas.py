from datetime import datetime

from pydantic import BaseModel, Field, field_validator

# The settings a screen may save. Anything else is refused, so the table cannot be used as a general store.
# dashboard-layout: the Dashboard cards and widgets. revenue-layout: the Revenue & Usage cards and widgets.
BOARD_NAMES = ("dashboard-layout", "revenue-layout")

MAX_ITEMS = 100
MAX_ID_LENGTH = 60


class BoardLayout(BaseModel):
    """The shape both boards save: the ids of the cards (kpis) and widgets in the order shown, and optionally one mixed order."""

    kpis: list[str] = Field(max_length=MAX_ITEMS)
    widgets: list[str] = Field(max_length=MAX_ITEMS)
    order: list[str] | None = Field(default=None, max_length=MAX_ITEMS * 2)

    @field_validator("kpis", "widgets", "order")
    @classmethod
    def _ids(cls, ids: list[str] | None) -> list[str] | None:
        if ids is None:
            return ids
        for item in ids:
            if not item or len(item) > MAX_ID_LENGTH or not item.replace("_", "").replace("-", "").isalnum():
                raise ValueError("an id must be 1 to 60 letters, digits, - or _")
        return ids


class PreferenceIn(BaseModel):
    value: BoardLayout


class PreferenceOut(BaseModel):
    name: str
    # None until this person has saved the setting at least once.
    value: BoardLayout | None = None
    updated_at: datetime | None = None
