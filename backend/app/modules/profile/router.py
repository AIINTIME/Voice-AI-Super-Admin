import logging
from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.profile.models import SaProfile
from app.modules.profile.schemas import ProfileOut, ProfileUpdate

router = APIRouter()
log = logging.getLogger(__name__)

# What a profile that nobody has saved yet shows, and what its first save stores. The same values migration q9c4e6a8b732 inserts.
DEFAULT_ROLE = "Super Admin"
DEFAULT_ORG_NAME = "InTime"
DEFAULT_ORG_ID = "INT"


def _find(db: Session, email: str) -> SaProfile | None:
    """The row for this login email (case does not matter), or None."""
    return db.scalar(select(SaProfile).where(func.lower(SaProfile.email) == email.strip().lower()))


@router.get("", response_model=ProfileOut)
def get_profile(email: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> ProfileOut | SaProfile:
    """The profile for the signed-in Super Admin: their own row.

    With no row the screen still opens, empty and ready for Edit Details. Nothing is written here: the row is created by the first save.
    """
    row = _find(db, email)
    if row is not None:
        return row
    login = email.strip().lower()
    log.warning("No sa_profile row for the signed-in account %s. Showing an empty profile; the first save creates the row.", login)
    return ProfileOut(
        full_name="",
        email=login,
        phone_number="",
        role=DEFAULT_ROLE,
        org_name=DEFAULT_ORG_NAME,
        org_id=DEFAULT_ORG_ID,
        account_created_on=None,
    )


@router.patch("", response_model=ProfileOut)
def update_profile(body: ProfileUpdate, email: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> SaProfile:
    """Save Edit Details: full name and phone number. Nothing else can be changed here.

    With no row yet, the first save creates it: the name and phone from the form, plus the default role and organisation.
    """
    row = _find(db, email)
    if row is None:
        row = SaProfile(
            email=email.strip().lower(),
            full_name=body.full_name,
            phone_number=body.phone_number,
            role=DEFAULT_ROLE,
            org_name=DEFAULT_ORG_NAME,
            org_id=DEFAULT_ORG_ID,
            account_created_on=date.today(),
        )
        db.add(row)
        try:
            db.commit()
        except IntegrityError:
            # Two saves arrived together and the other one created the row first. Update that row instead.
            db.rollback()
            row = _find(db, email)
            if row is None:
                raise
            row.full_name = body.full_name
            row.phone_number = body.phone_number
            db.commit()
        return row
    row.full_name = body.full_name
    row.phone_number = body.phone_number
    db.commit()
    return row
