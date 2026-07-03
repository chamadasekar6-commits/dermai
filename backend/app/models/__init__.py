"""SQLAlchemy ORM Models"""

from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, Text, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(20), default="user")  # "admin" | "user"
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    predictions = relationship("Prediction", back_populates="user")


class DatasetImage(Base):
    __tablename__ = "dataset_images"

    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String(255), nullable=False)
    original_filename = Column(String(255))
    skin_class = Column(String(50), nullable=False, index=True)
    file_path = Column(String(500), nullable=False)
    file_size = Column(Integer)
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now())
    uploaded_by = Column(Integer, ForeignKey("users.id"))


class Treatment(Base):
    __tablename__ = "treatments"

    id = Column(Integer, primary_key=True, index=True)
    skin_class = Column(String(50), unique=True, nullable=False, index=True)
    label = Column(String(100), nullable=False)
    main_treatment = Column(String(255), nullable=False)
    alternatives = Column(Text)          # comma-separated
    description = Column(Text)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), server_default=func.now())

    @property
    def alternatives_list(self):
        if self.alternatives:
            return [a.strip() for a in self.alternatives.split(",") if a.strip()]
        return []


class Prediction(Base):
    __tablename__ = "predictions"

    id = Column(Integer, primary_key=True, index=True)
    image_path = Column(String(500))
    predicted_class = Column(String(50))
    confidence = Column(Float)
    all_scores = Column(Text)           # JSON string
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    user = relationship("User", back_populates="predictions")


class TrainingSession(Base):
    __tablename__ = "training_sessions"

    id = Column(Integer, primary_key=True, index=True)
    status = Column(String(20), default="pending")   # pending|running|done|failed
    epochs = Column(Integer)
    final_accuracy = Column(Float, nullable=True)
    final_loss = Column(Float, nullable=True)
    val_accuracy = Column(Float, nullable=True)
    val_loss = Column(Float, nullable=True)
    f1_scores = Column(Text, nullable=True)          # JSON: {class: f1_score}
    epoch_logs = Column(Text, nullable=True)         # JSON: [{epoch, accuracy, val_accuracy, loss, val_loss}]
    confusion_matrix = Column(Text, nullable=True)   # JSON: [[...], [...], ...]
    log = Column(Text, nullable=True)
    started_at = Column(DateTime(timezone=True), server_default=func.now())
    finished_at = Column(DateTime(timezone=True), nullable=True)
    started_by = Column(Integer, ForeignKey("users.id"))
