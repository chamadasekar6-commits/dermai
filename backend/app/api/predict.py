"""
POST /api/predict
Accepts image upload, runs CNN inference, returns skin class + treatment.
"""

import os
import json
import uuid
from fastapi import APIRouter, File, UploadFile, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import get_current_user
from app.core.config import settings
from app.services import cnn_service
from app.models import Treatment, Prediction

router = APIRouter()

ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp", "image/jpg"}


@router.get("/predict/history")
async def prediction_history(
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    from sqlalchemy import func
    count_result = await db.execute(select(func.count(Prediction.id)))
    total = count_result.scalar() or 0

    result = await db.execute(
        select(Prediction).order_by(Prediction.created_at.desc()).limit(10)
    )
    preds = result.scalars().all()
    return {
        "total": total,
        "predictions": [
            {
                "id": p.id,
                "predicted_class": p.predicted_class,
                "confidence": p.confidence,
                "created_at": p.created_at,
            }
            for p in preds
        ],
    }


@router.get("/predict/history/user")
async def prediction_history_user(
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Get prediction history for current user with treatment info."""
    import json as _json

    query = select(Prediction).order_by(Prediction.created_at.desc())
    if current_user:
        query = query.where(Prediction.user_id == current_user.id)
    query = query.limit(20)

    result = await db.execute(query)
    preds = result.scalars().all()

    items = []
    for p in preds:
        treatment_result = await db.execute(
            select(Treatment).where(Treatment.skin_class == p.predicted_class)
        )
        treatment = treatment_result.scalar_one_or_none()

        all_scores = None
        if p.all_scores:
            try:
                all_scores = _json.loads(p.all_scores)
            except Exception:
                pass

        image_url = None
        if p.image_path:
            # Normalize path separators and URL-encode the filename
            from urllib.parse import quote
            filename = os.path.basename(p.image_path.replace("\\", "/"))
            image_url = f"/uploads/predict/{quote(filename)}"

        items.append({
            "id": p.id,
            "class": p.predicted_class,
            "confidence": p.confidence,
            "all_scores": all_scores,
            "treatment": treatment.main_treatment if treatment else "-",
            "alternatives": treatment.alternatives_list if treatment else [],
            "description": treatment.description if treatment else "",
            "date": p.created_at,
            "image_url": image_url,
        })

    return {"total": len(items), "predictions": items}


@router.delete("/predict/history/{prediction_id}")
async def delete_prediction(
    prediction_id: int,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    from sqlalchemy import delete as sql_delete
    result = await db.execute(
        select(Prediction).where(Prediction.id == prediction_id)
    )
    pred = result.scalar_one_or_none()
    if not pred:
        raise HTTPException(404, "Prediksi tidak ditemukan")
    # Only allow deleting own predictions
    if pred.user_id != current_user.id:
        raise HTTPException(403, "Tidak diizinkan")
    # Delete image file
    if pred.image_path and os.path.exists(pred.image_path):
        try:
            os.remove(pred.image_path)
        except Exception:
            pass
    await db.execute(sql_delete(Prediction).where(Prediction.id == prediction_id))
    await db.commit()
    return {"message": "Riwayat dihapus"}


@router.post("/predict")
async def predict_skin(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    # Validate file type
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(400, "Format file tidak didukung. Gunakan JPG, PNG, atau WEBP.")

    # Read image bytes
    image_bytes = await file.read()
    if len(image_bytes) > settings.MAX_FILE_SIZE:
        raise HTTPException(400, f"Ukuran file maksimal {settings.MAX_FILE_SIZE // (1024*1024)}MB.")

    # Run CNN inference in thread pool to avoid blocking async event loop
    try:
        import asyncio as _asyncio
        loop = _asyncio.get_event_loop()
        result = await loop.run_in_executor(None, cnn_service.predict, image_bytes)
    except ValueError as e:
        raise HTTPException(503, str(e))
    except Exception as e:
        raise HTTPException(500, f"Gagal melakukan prediksi: {str(e)}")

    predicted_class = result["class"]

    # Fetch treatment from knowledge base
    treatment_result = await db.execute(
        select(Treatment).where(Treatment.skin_class == predicted_class)
    )
    treatment = treatment_result.scalar_one_or_none()

    # Save image file for history
    save_path = None
    try:
        filename = f"{uuid.uuid4().hex}_{file.filename}"
        save_path = os.path.join(settings.UPLOAD_DIR, "predict", filename)
        with open(save_path, "wb") as f:
            f.write(image_bytes)
    except Exception:
        pass  # Non-critical

    # Save prediction to DB
    pred_record = Prediction(
        image_path=save_path,
        predicted_class=predicted_class,
        confidence=result["confidence"],
        all_scores=json.dumps(result["all_scores"]),
        user_id=current_user.id if current_user else None,
    )
    db.add(pred_record)
    await db.commit()
    await db.refresh(pred_record)

    response = {
        "prediction_id": pred_record.id,
        "class": predicted_class,
        "confidence": result["confidence"],
        "all_scores": result["all_scores"],
        "treatment": treatment.main_treatment if treatment else "Konsultasikan dengan dokter",
        "alternatives": treatment.alternatives_list if treatment else [],
        "description": treatment.description if treatment else "",
        "label": treatment.label if treatment else predicted_class.title(),
    }
    return response
