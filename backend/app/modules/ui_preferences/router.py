from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.ui_preferences.models import SaUiPreference
from app.modules.ui_preferences.schemas import BOARD_NAMES, BoardLayout, PreferenceIn, PreferenceOut

router = APIRouter()


def _checked(name: str) -> str:
    if name not in BOARD_NAMES:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown setting")
    return name


def _out(name: str, row: SaUiPreference | None) -> PreferenceOut:
    if row is None:
        return PreferenceOut(name=name)
    return PreferenceOut(name=name, value=BoardLayout.model_validate(row.value), updated_at=row.updated_at)


@router.get("/{name}", response_model=PreferenceOut)
def get_preference(name: str, email: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> PreferenceOut:
    """The signed-in Super Admin's saved setting, or an empty answer when they have never saved it. Nothing is written."""
    row = db.get(SaUiPreference, (email.strip().lower(), _checked(name)))
    return _out(name, row)


@router.put("/{name}", response_model=PreferenceOut)
def put_preference(name: str, body: PreferenceIn, email: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> PreferenceOut:
    """Save the setting for the signed-in Super Admin. The newest save wins. One statement, so two devices saving together cannot clash."""
    key = email.strip().lower()
    value = body.value.model_dump(exclude_none=True)
    now = datetime.now(timezone.utc)
    statement = insert(SaUiPreference).values(email=key, name=_checked(name), value=value, updated_at=now)
    db.execute(statement.on_conflict_do_update(index_elements=["email", "name"], set_={"value": value, "updated_at": func.now()}))
    db.commit()
    return _out(name, db.get(SaUiPreference, (key, name)))
