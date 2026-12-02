from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.modules.profile.models import SaProfile
from app.modules.profile.schemas import ProfileOut, ProfileUpdate

router = APIRouter()


def _own_row(db: Session, email: str) -> SaProfile:
    row = db.scalar(select(SaProfile).where(func.lower(SaProfile.email) == email.lower()))
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No profile is set up for this account")
    return row


@router.get("", response_model=ProfileOut)
def get_profile(email: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> SaProfile:
    """The signed-in Super Admin's profile. Each Super Admin can read only their own row."""
    return _own_row(db, email)


@router.patch("", response_model=ProfileOut)
def update_profile(body: ProfileUpdate, email: str = Depends(require_super_admin), db: Session = Depends(get_db)) -> SaProfile:
    """Save Edit Details: full name and phone number of the signed-in Super Admin. Nothing else can be changed here."""
    row = _own_row(db, email)
    row.full_name = body.full_name
    row.phone_number = body.phone_number
    db.commit()
    return row
