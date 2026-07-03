"""
DermAI - Skin Classification System
FastAPI Backend with MobileNetV2 CNN
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os

from app.api import predict, dataset, training, treatment, auth
from app.core.config import settings
from app.core.database import init_db
from app.services import cnn_service

app = FastAPI(
    title="DermAI API",
    description="Skin Classification System using MobileNetV2 CNN",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Static files for dataset images
os.makedirs("uploads/dataset", exist_ok=True)
os.makedirs("uploads/predict", exist_ok=True)
os.makedirs("models", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

# Include routers
app.include_router(auth.router,      prefix="/api/auth",      tags=["auth"])
app.include_router(predict.router,   prefix="/api",           tags=["predict"])
app.include_router(dataset.router,   prefix="/api/dataset",   tags=["dataset"])
app.include_router(training.router,  prefix="/api/train",     tags=["training"])
app.include_router(treatment.router, prefix="/api/treatment", tags=["treatment"])

@app.on_event("startup")
async def startup_event():
    await init_db()

@app.get("/")
async def root():
    return {"message": "DermAI API is running", "version": "1.0.0"}

@app.get("/api/health")
async def health():
    return {"status": "ok"}
