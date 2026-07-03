from pydantic_settings import BaseSettings
from typing import List
import os


class Settings(BaseSettings):
    # App
    APP_NAME: str = "DermAI"
    DEBUG: bool = False

    # Security
    SECRET_KEY: str = "dermai-secret-key-change-in-production-2024"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours

    # Database — default ke SQLite untuk kemudahan deploy gratis
    DATABASE_URL: str = "sqlite+aiosqlite:///./dermai.db"

    # CORS
    ALLOWED_ORIGINS: List[str] = ["http://localhost:3000", "http://localhost:5173", "http://localhost:5500", "*"]

    # Model
    MODEL_PATH: str = "models/dermai_mobilenetv2.keras"
    IMG_SIZE: int = 224
    BATCH_SIZE: int = 32
    EPOCHS: int = 20
    LEARNING_RATE: float = 0.001

    # Upload
    UPLOAD_DIR: str = "uploads"
    MAX_FILE_SIZE: int = 10 * 1024 * 1024  # 10MB

    # Skin classes
    SKIN_CLASSES: List[str] = [
        "normal",
        "kering",
        "berminyak",
        "berjerawat"
    ]

    class Config:
        env_file = ".env"


settings = Settings()
