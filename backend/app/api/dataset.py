"""
Dataset API
GET    /api/dataset          - list all images with stats
POST   /api/dataset/upload   - upload images with skin class label
DELETE /api/dataset/{id}     - delete a dataset image
"""

import os
import uuid
import shutil
from fastapi import APIRouter, File, UploadFile, Depends, HTTPException, Form
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, func

from app.core.database import get_db
from app.core.security import require_admin
from app.core.config import settings
from app.models import DatasetImage

router = APIRouter()

ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp", "image/jpg"}
DATASET_DIR = os.path.join(settings.UPLOAD_DIR, "dataset")


@router.get("")
async def list_dataset(
    skin_class: str = None,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    """Return dataset stats and image list."""
    # Per-class counts
    from app.core.config import settings as cfg
    stats = {}
    for cls in cfg.SKIN_CLASSES:
        result = await db.execute(
            select(func.count(DatasetImage.id)).where(DatasetImage.skin_class == cls)
        )
        stats[cls] = result.scalar() or 0

    # Image list
    query = select(DatasetImage).order_by(DatasetImage.uploaded_at.desc())
    if skin_class:
        query = query.where(DatasetImage.skin_class == skin_class)
    result = await db.execute(query.limit(200))
    images = result.scalars().all()

    return {
        "stats": stats,
        "total": sum(stats.values()),
        "images": [
            {
                "id": img.id,
                "filename": img.original_filename,
                "skin_class": img.skin_class,
                "url": f"/uploads/dataset/{img.skin_class}/{img.filename}",
                "uploaded_at": img.uploaded_at,
            }
            for img in images
        ],
    }


@router.post("/upload")
async def upload_dataset(
    skin_class: str = Form(...),
    files: list[UploadFile] = File(...),
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    """Upload multiple images to a skin class folder."""
    from app.core.config import settings as cfg
    if skin_class not in cfg.SKIN_CLASSES:
        raise HTTPException(400, f"Kelas tidak valid: {skin_class}")

    class_dir = os.path.join(DATASET_DIR, skin_class)
    os.makedirs(class_dir, exist_ok=True)

    uploaded = []
    errors = []

    for file in files:
        if file.content_type not in ALLOWED_TYPES:
            errors.append(f"{file.filename}: format tidak didukung")
            continue

        image_bytes = await file.read()
        if len(image_bytes) > settings.MAX_FILE_SIZE:
            errors.append(f"{file.filename}: ukuran terlalu besar")
            continue

        # Validate it's a real image
        try:
            from PIL import Image
            import io
            Image.open(io.BytesIO(image_bytes)).verify()
        except Exception:
            errors.append(f"{file.filename}: file rusak atau bukan gambar")
            continue

        # Save file
        ext = os.path.splitext(file.filename)[1].lower() or ".jpg"
        unique_name = f"{uuid.uuid4().hex}{ext}"
        dest = os.path.join(class_dir, unique_name)

        with open(dest, "wb") as f:
            f.write(image_bytes)

        # DB record
        record = DatasetImage(
            filename=unique_name,
            original_filename=file.filename,
            skin_class=skin_class,
            file_path=dest,
            file_size=len(image_bytes),
            uploaded_by=current_user.id,
        )
        db.add(record)
        uploaded.append(file.filename)

    await db.commit()

    return {
        "uploaded": len(uploaded),
        "files": uploaded,
        "errors": errors,
        "skin_class": skin_class,
    }


@router.delete("")
async def delete_all_dataset(
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    """Delete ALL dataset images across all classes."""
    if os.path.isdir(DATASET_DIR):
        shutil.rmtree(DATASET_DIR)
    os.makedirs(DATASET_DIR, exist_ok=True)

    await db.execute(delete(DatasetImage))
    await db.commit()
    return {"message": "Seluruh dataset berhasil dihapus"}


@router.delete("/class/{skin_class}")
async def delete_class_dataset(
    skin_class: str,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    """Delete ALL images for a specific skin class."""
    class_dir = os.path.join(DATASET_DIR, skin_class)
    if os.path.isdir(class_dir):
        shutil.rmtree(class_dir)

    await db.execute(delete(DatasetImage).where(DatasetImage.skin_class == skin_class))
    await db.commit()
    return {"message": f"Dataset kelas '{skin_class}' berhasil dihapus"}


@router.delete("/{image_id}")
async def delete_dataset_image(
    image_id: int,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    result = await db.execute(select(DatasetImage).where(DatasetImage.id == image_id))
    image = result.scalar_one_or_none()
    if not image:
        raise HTTPException(404, "Gambar tidak ditemukan")

    # Delete file from disk
    if image.file_path and os.path.exists(image.file_path):
        os.remove(image.file_path)

    await db.execute(delete(DatasetImage).where(DatasetImage.id == image_id))
    await db.commit()
    return {"message": "Gambar berhasil dihapus", "id": image_id}
