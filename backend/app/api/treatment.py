"""
Treatment Knowledge Base API
GET    /api/treatment         - list all treatments
GET    /api/treatment/{class} - get treatment for a skin class
POST   /api/treatment         - create (admin)
PUT    /api/treatment/{id}    - update (admin)
DELETE /api/treatment/{id}    - delete (admin)
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete

from app.core.database import get_db
from app.core.security import require_admin, get_current_user
from app.models import Treatment

router = APIRouter()


class TreatmentCreate(BaseModel):
    skin_class: str
    label: str
    main_treatment: str
    alternatives: Optional[str] = ""
    description: Optional[str] = ""


class TreatmentUpdate(BaseModel):
    label: Optional[str] = None
    main_treatment: Optional[str] = None
    alternatives: Optional[str] = None
    description: Optional[str] = None


def treatment_to_dict(t: Treatment) -> dict:
    return {
        "id": t.id,
        "skin_class": t.skin_class,
        "label": t.label,
        "main_treatment": t.main_treatment,
        "alternatives": t.alternatives_list,
        "alternatives_raw": t.alternatives or "",
        "description": t.description,
        "updated_at": t.updated_at,
    }


@router.get("")
async def list_treatments(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Treatment).order_by(Treatment.id))
    treatments = result.scalars().all()
    return [treatment_to_dict(t) for t in treatments]


@router.get("/{skin_class}")
async def get_treatment(skin_class: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Treatment).where(Treatment.skin_class == skin_class))
    treatment = result.scalar_one_or_none()
    if not treatment:
        raise HTTPException(404, f"Treatment untuk kelas '{skin_class}' tidak ditemukan")
    return treatment_to_dict(treatment)


@router.post("")
async def create_treatment(
    data: TreatmentCreate,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    # Check duplicate
    result = await db.execute(select(Treatment).where(Treatment.skin_class == data.skin_class))
    if result.scalar_one_or_none():
        raise HTTPException(409, f"Treatment untuk kelas '{data.skin_class}' sudah ada")

    treatment = Treatment(**data.dict())
    db.add(treatment)
    await db.commit()
    await db.refresh(treatment)
    return treatment_to_dict(treatment)


@router.put("/{treatment_id}")
async def update_treatment(
    treatment_id: int,
    data: TreatmentUpdate,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    result = await db.execute(select(Treatment).where(Treatment.id == treatment_id))
    treatment = result.scalar_one_or_none()
    if not treatment:
        raise HTTPException(404, "Treatment tidak ditemukan")

    for field, value in data.dict(exclude_unset=True).items():
        setattr(treatment, field, value)

    await db.commit()
    await db.refresh(treatment)
    return treatment_to_dict(treatment)


@router.delete("/{treatment_id}")
async def delete_treatment(
    treatment_id: int,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    result = await db.execute(select(Treatment).where(Treatment.id == treatment_id))
    if not result.scalar_one_or_none():
        raise HTTPException(404, "Treatment tidak ditemukan")

    await db.execute(delete(Treatment).where(Treatment.id == treatment_id))
    await db.commit()
    return {"message": "Treatment berhasil dihapus", "id": treatment_id}
