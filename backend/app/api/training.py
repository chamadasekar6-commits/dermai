"""
Training API — POST /api/train
Streams training progress via Server-Sent Events (SSE).
"""

import asyncio
import json
import os
import threading
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import require_admin
from app.core.config import settings
from app.services import cnn_service
from app.models import TrainingSession

router = APIRouter()

# Global training state (single instance for simplicity)
_training_state = {"running": False, "session_id": None}


async def update_training_result(session_id: int, result: dict, status: str):
    """Update training session in database with final results."""
    from datetime import datetime
    from app.core.database import AsyncSessionLocal
    import json

    async with AsyncSessionLocal() as db:
        try:
            from sqlalchemy import update
            stmt = update(TrainingSession).where(TrainingSession.id == session_id).values(
                status=status,
                val_accuracy=result.get("val_accuracy"),
                val_loss=result.get("val_loss"),
                f1_scores=json.dumps(result.get("f1_scores", {})),
                epoch_logs=json.dumps(result.get("epoch_logs", [])),
                confusion_matrix=json.dumps(result.get("confusion_matrix")) if result.get("confusion_matrix") else None,
                log=json.dumps(result.get("classification_report", {})),
                finished_at=datetime.utcnow()
            )
            await db.execute(stmt)
            await db.commit()
        except Exception as e:
            print(f"[DB UPDATE ERROR] {e}")


@router.post("/start")
async def start_training(
    epochs: int = settings.EPOCHS,
    batch_size: int = settings.BATCH_SIZE,
    learning_rate: float = settings.LEARNING_RATE,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    """Start model training. Returns session_id for SSE stream."""
    if _training_state["running"]:
        raise HTTPException(409, "Training sedang berjalan. Tunggu hingga selesai.")

    dataset_dir = os.path.join(settings.UPLOAD_DIR, "dataset")
    
    # Validate dataset exists
    if not os.path.isdir(dataset_dir):
        raise HTTPException(400, "Dataset belum tersedia. Upload dataset terlebih dahulu.")

    # Check each class folder has images
    from app.core.config import settings as cfg
    missing = []
    for cls in cfg.SKIN_CLASSES:
        cls_dir = os.path.join(dataset_dir, cls)
        if not os.path.isdir(cls_dir) or not any(
            f.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))
            for f in os.listdir(cls_dir)
        ):
            missing.append(cls)

    if missing:
        raise HTTPException(
            400,
            f"Dataset kurang untuk kelas: {', '.join(missing)}. "
            "Pastikan setiap kelas memiliki minimal 1 gambar."
        )

    # Create DB record
    session = TrainingSession(
        status="running",
        epochs=epochs,
        started_by=current_user.id,
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)
    session_id = session.id

    _training_state["running"] = True
    _training_state["session_id"] = session_id

    # Use thread-safe SimpleQueue — works across threads without event loop issues
    import queue as _stdlib_queue
    thread_queue = _stdlib_queue.Queue()  # Queue supports timeout, SimpleQueue does not

    def run_training():
        import traceback
        try:
            result = cnn_service.train_model_sync(
                dataset_dir=dataset_dir,
                epochs=epochs,
                batch_size=batch_size,
                learning_rate=learning_rate,
                progress_queue=thread_queue,
            )
            # Update DB in a new event loop
            import asyncio as _a
            loop = _a.new_event_loop()
            loop.run_until_complete(update_training_result(session_id, result, "done"))
            loop.close()
        except Exception as e:
            error_msg = f"{type(e).__name__}: {str(e)}\n{traceback.format_exc()}"
            print(f"[TRAINING ERROR] {error_msg}")
            thread_queue.put({"status": "failed", "error": str(e)})
            try:
                import asyncio as _a
                loop = _a.new_event_loop()
                loop.run_until_complete(update_training_result(session_id, {}, "failed"))
                loop.close()
            except Exception:
                pass
        finally:
            _training_state["running"] = False

    thread = threading.Thread(target=run_training, daemon=True)
    thread.start()

    _training_state["thread_queue"] = thread_queue
    _training_state["thread"] = thread
    _training_state["db_session_id"] = session_id

    return {"session_id": session_id, "message": "Training dimulai"}


@router.get("/stream/{session_id}")
async def stream_training(
    session_id: int,
    token: str = None,
    db: AsyncSession = Depends(get_db),
):
    """SSE endpoint: streams epoch progress as JSON events."""
    
    # Validate token from query parameter
    async def event_generator():
        if not token:
            yield f"data: {json.dumps({'error': 'Token required'})}\n\n"
            return
        
        try:
            from jose import jwt, JWTError
            from app.core.config import settings
            from app.models import User
            from sqlalchemy import select
            
            payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
            email = payload.get("sub")
            result = await db.execute(select(User).where(User.email == email))
            user = result.scalar_one_or_none()
            
            if not user or user.role != "admin":
                yield f"data: {json.dumps({'error': 'Admin access required'})}\n\n"
                return
        except (JWTError, Exception):
            yield f"data: {json.dumps({'error': 'Invalid token'})}\n\n"
            return

        queue = _training_state.get("thread_queue")
        if not queue:
            yield f"data: {json.dumps({'error': 'No active training session'})}\n\n"
            return

        import queue as _q
        loop = asyncio.get_event_loop()

        while True:
            try:
                # Run blocking queue.get in thread pool to avoid blocking event loop
                data = await loop.run_in_executor(
                    None, lambda: queue.get(timeout=30)
                )
                yield f"data: {json.dumps(data)}\n\n"

                if data.get("status") in ("done", "failed"):
                    _training_state["running"] = False
                    cnn_service.reload_model()
                    break
            except Exception as e:
                if "Empty" in type(e).__name__:
                    yield "data: {\"heartbeat\": true}\n\n"
                    continue
                yield f"data: {json.dumps({'error': str(e)})}\n\n"
                break

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/status")
async def training_status(current_user=Depends(require_admin)):
    return {
        "running": _training_state["running"],
        "session_id": _training_state.get("session_id"),
        "model_exists": os.path.exists(settings.MODEL_PATH),
    }


@router.get("/history")
async def training_history(
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    result = await db.execute(
        select(TrainingSession).order_by(TrainingSession.started_at.desc()).limit(10)
    )
    sessions = result.scalars().all()
    session_list = [
        {
            "id": s.id,
            "status": s.status,
            "epochs": s.epochs,
            "val_accuracy": s.val_accuracy,
            "val_loss": s.val_loss,
            "started_at": s.started_at,
            "finished_at": s.finished_at,
        }
        for s in sessions
    ]
    return {"sessions": session_list, "total": len(session_list)}


@router.get("/results/{session_id}")
async def training_results(
    session_id: int,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(require_admin),
):
    """Get detailed training results including F1 scores and epoch logs."""
    import json
    result = await db.execute(
        select(TrainingSession).where(TrainingSession.id == session_id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(404, "Sesi training tidak ditemukan")

    f1_scores = {}
    epoch_logs = []
    confusion_matrix_data = None
    classification_report = {}
    try:
        if session.f1_scores:
            f1_scores = json.loads(session.f1_scores)
        if session.epoch_logs:
            epoch_logs = json.loads(session.epoch_logs)
        if session.confusion_matrix:
            confusion_matrix_data = json.loads(session.confusion_matrix)
        if session.log:
            classification_report = json.loads(session.log)
    except Exception:
        pass

    return {
        "id": session.id,
        "status": session.status,
        "epochs": session.epochs,
        "val_accuracy": session.val_accuracy,
        "val_loss": session.val_loss,
        "f1_scores": f1_scores,
        "epoch_logs": epoch_logs,
        "confusion_matrix": confusion_matrix_data,
        "classification_report": classification_report,
        "started_at": session.started_at,
        "finished_at": session.finished_at,
    }
