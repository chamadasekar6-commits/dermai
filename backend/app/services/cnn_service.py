"""
CNN Service using ONNX Runtime for inference.
Training still uses MobileNetV2 via PyTorch/Keras.
"""

import os
import io
import numpy as np
from pathlib import Path
from typing import Optional, Dict, Any, Callable
import asyncio
import logging

logger = logging.getLogger(__name__)

# ──────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────
IMG_SIZE = 224
# Must match ImageFolder alphabetical sort order: berjerawat=0, berminyak=1, kering=2, normal=3
SKIN_CLASSES = ["berjerawat", "berminyak", "kering", "normal"]
MODEL_PATH = "models/dermai_mobilenetv2.keras"
ONNX_PATH  = "models/dermai_v3.onnx"


# ──────────────────────────────────────────────
# PyTorch helpers (used for training only)
# ──────────────────────────────────────────────

def _get_torch():
    import torch
    import torch.nn as nn
    import torchvision.models as tvm
    return torch, nn, tvm


# ──────────────────────────────────────────────
# Model Builder (PyTorch)
# ──────────────────────────────────────────────

def _make_mobilenet_head(nn, num_classes: int):
    """
    Lightweight classifier head — lighter dropout = sharper logits = better confidence.
    Must match train_full.py architecture exactly.
    """
    return nn.Sequential(
        nn.Dropout(0.3),
        nn.Linear(1280, 256),
        nn.ReLU(inplace=True),
        nn.Dropout(0.2),
        nn.Linear(256, num_classes),
    )


def build_model(num_classes: int = 4, learning_rate: float = 0.001):
    torch, nn, tvm = _get_torch()

    import ssl
    ssl._create_default_https_context = ssl._create_unverified_context

    class DermAIModel(nn.Module):
        def __init__(self):
            super().__init__()
            base = tvm.mobilenet_v2(weights="IMAGENET1K_V1")
            self.features = base.features
            self.pool     = nn.AdaptiveAvgPool2d(1)
            self.head     = _make_mobilenet_head(nn, num_classes)

        def forward(self, x):
            x = x / 127.5 - 1.0
            x = self.features(x)
            x = self.pool(x).flatten(1)
            return self.head(x)

    model = DermAIModel()
    for p in model.features.parameters():
        p.requires_grad = False

    optimizer = torch.optim.AdamW(
        filter(lambda p: p.requires_grad, model.parameters()),
        lr=learning_rate,
        weight_decay=1e-4,
    )
    return model, optimizer


def _build_model_arch():
    """Reconstruct model arch for loading checkpoints — must match train_full.py."""
    torch, nn, tvm = _get_torch()

    class DermAIModel(nn.Module):
        def __init__(self):
            super().__init__()
            base = tvm.mobilenet_v2(weights=None)
            self.features = base.features
            self.pool     = nn.AdaptiveAvgPool2d(1)
            self.head     = _make_mobilenet_head(nn, len(SKIN_CLASSES))

        def forward(self, x):
            x = x / 127.5 - 1.0
            x = self.features(x)
            x = self.pool(x).flatten(1)
            return self.head(x)

    return DermAIModel()


def unfreeze_top_layers(model, optimizer, num_layers: int = 20, learning_rate: float = 1e-5):
    torch, nn, tvm = _get_torch()
    # Unfreeze last num_layers of features
    all_layers = list(model.features.children())
    for layer in all_layers[:-num_layers]:
        for p in layer.parameters():
            p.requires_grad = False
    for layer in all_layers[-num_layers:]:
        for p in layer.parameters():
            p.requires_grad = True

    optimizer = torch.optim.Adam(
        filter(lambda p: p.requires_grad, model.parameters()),
        lr=learning_rate
    )
    return model, optimizer


# ──────────────────────────────────────────────
# Data Pipeline (PyTorch)
# ──────────────────────────────────────────────

def build_data_generators(dataset_dir: str, batch_size: int = 32, validation_split: float = 0.2):
    torch, nn, tvm = _get_torch()
    from torchvision import datasets, transforms
    from torch.utils.data import DataLoader, random_split, Subset

    # Aggressive augmentation for small datasets (~160 images/class)
    train_tf = transforms.Compose([
        transforms.Resize((256, 256)),
        transforms.RandomCrop((IMG_SIZE, IMG_SIZE)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomVerticalFlip(p=0.1),
        transforms.RandomRotation(30),
        transforms.ColorJitter(brightness=0.4, contrast=0.4, saturation=0.3, hue=0.1),
        transforms.RandomGrayscale(p=0.05),
        transforms.RandomPerspective(distortion_scale=0.2, p=0.3),
        transforms.ToTensor(),
        transforms.Lambda(lambda x: x * 255),  # keep [0,255] for model preprocess
        transforms.RandomErasing(p=0.1, scale=(0.02, 0.1)),
    ])
    val_tf = transforms.Compose([
        transforms.Resize((IMG_SIZE, IMG_SIZE)),
        transforms.ToTensor(),
        transforms.Lambda(lambda x: x * 255),
    ])

    full_ds = datasets.ImageFolder(dataset_dir)
    n_val   = int(len(full_ds) * validation_split)
    n_train = len(full_ds) - n_val
    train_idx, val_idx = random_split(
        range(len(full_ds)), [n_train, n_val],
        generator=torch.Generator().manual_seed(42)
    )

    # Wrap with transforms without polluting the shared dataset
    class SubsetWithTransform(torch.utils.data.Dataset):
        def __init__(self, dataset, indices, transform):
            self.dataset   = dataset
            self.indices   = list(indices)
            self.transform = transform

        def __len__(self):
            return len(self.indices)

        def __getitem__(self, idx):
            img, label = self.dataset.imgs[self.indices[idx]]
            from PIL import Image as _PIL
            image = _PIL.open(img).convert("RGB")
            return self.transform(image), label

    train_ds = SubsetWithTransform(full_ds, train_idx, train_tf)
    val_ds   = SubsetWithTransform(full_ds, val_idx,   val_tf)

    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True,  num_workers=0, pin_memory=False)
    val_loader   = DataLoader(val_ds,   batch_size=batch_size, shuffle=False, num_workers=0, pin_memory=False)

    return train_loader, val_loader


# ──────────────────────────────────────────────
# Training
# ──────────────────────────────────────────────

class TrainingProgressCallback:
    def __init__(self, queue, total_epochs: int):
        # queue is a thread-safe queue.SimpleQueue
        self.queue = queue
        self.total_epochs = total_epochs
        self.epoch_logs: list = []

    def report(self, epoch, accuracy, val_accuracy, loss, val_loss):
        data = {
            "epoch": epoch + 1,
            "total_epochs": self.total_epochs,
            "accuracy": round(float(accuracy), 4),
            "val_accuracy": round(float(val_accuracy), 4),
            "loss": round(float(loss), 4),
            "val_loss": round(float(val_loss), 4),
            "status": "training",
        }
        self.epoch_logs.append({k: data[k] for k in ["epoch","accuracy","val_accuracy","loss","val_loss"]})
        # Print live progress to stdout
        import sys
        ep  = data["epoch"]
        tot = data["total_epochs"]
        ta  = data["accuracy"] * 100
        va  = data["val_accuracy"] * 100
        tl  = data["loss"]
        vl  = data["val_loss"]
        print(f"  Epoch {ep:2d}/{tot} — train_acc={ta:.1f}%  val_acc={va:.1f}%  loss={tl:.4f}  val_loss={vl:.4f}", flush=True)
        try:
            self.queue.put(data, block=False)  # non-blocking put
        except Exception:
            pass


def train_model_sync(
    dataset_dir: str,
    epochs: int = 20,
    batch_size: int = 32,
    learning_rate: float = 0.001,
    progress_queue=None,  # queue.SimpleQueue
) -> Dict[str, Any]:
    """Synchronous training — runs in its own thread."""
    torch, nn, tvm = _get_torch()

    device = torch.device("cpu")
    train_loader, val_loader = build_data_generators(dataset_dir, batch_size)
    model, optimizer = build_model(num_classes=len(SKIN_CLASSES), learning_rate=learning_rate)
    model.to(device)

    # No label smoothing — we want sharp logits for accurate confidence
    criterion = nn.CrossEntropyLoss()
    progress_cb = TrainingProgressCallback(progress_queue, epochs) if progress_queue else None

    best_val_acc = 0.0
    os.makedirs("models", exist_ok=True)

    # Phase 1: train head only (frozen backbone)
    phase1_epochs = min(max(5, epochs // 3), 10)

    # Cosine annealing scheduler for smooth LR decay
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=phase1_epochs, eta_min=1e-6)

    def run_epoch(loader, training=True):
        model.train(training)
        total_loss, correct, total = 0.0, 0, 0
        ctx = torch.enable_grad() if training else torch.no_grad()
        with ctx:
            for imgs, labels in loader:
                imgs, labels = imgs.to(device), labels.to(device)
                if training:
                    optimizer.zero_grad()
                out  = model(imgs)
                loss = criterion(out, labels)
                if training:
                    loss.backward()
                    torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
                    optimizer.step()
                total_loss += loss.item() * len(imgs)
                correct    += (out.argmax(1) == labels).sum().item()
                total      += len(imgs)
        return total_loss / total, correct / total

    for epoch in range(epochs):
        # Phase 2: unfreeze top layers for fine-tuning
        if epoch == phase1_epochs:
            model, optimizer = unfreeze_top_layers(model, optimizer, num_layers=14, learning_rate=learning_rate * 0.1)
            remaining = epochs - phase1_epochs
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=remaining, eta_min=1e-7)

        train_loss, train_acc = run_epoch(train_loader, training=True)
        val_loss,   val_acc   = run_epoch(val_loader,   training=False)

        scheduler.step()

        if val_acc > best_val_acc:
            best_val_acc = val_acc
            torch.save(model.state_dict(), "models/best_model.pt")

        if progress_cb:
            progress_cb.report(epoch, train_acc, val_acc, train_loss, val_loss)

    if os.path.exists("models/best_model.pt"):
        model.load_state_dict(torch.load("models/best_model.pt", map_location="cpu"))

    _export_onnx(model)

    # ── Temperature calibration on validation set ──
    try:
        _calibrate_temperature(model, val_loader, device)
    except Exception as e:
        logger.warning("Temperature calibration failed: %s", e)

    reload_model()

    f1_scores = {}
    confusion_matrix = None
    classification_report_data = {}
    try:
        from sklearn.metrics import (
            f1_score, confusion_matrix as sk_cm,
            precision_recall_fscore_support, accuracy_score
        )
        model.eval()
        all_preds, all_labels = [], []
        with torch.no_grad():
            for imgs, labels in val_loader:
                out = model(imgs.to(device))
                all_preds.extend(out.argmax(1).cpu().numpy())
                all_labels.extend(labels.numpy())

        # F1 scores
        f1_per = f1_score(all_labels, all_preds, average=None,
                          labels=list(range(len(SKIN_CLASSES))), zero_division=0)
        f1_scores = {cls: round(float(f), 4) for cls, f in zip(SKIN_CLASSES, f1_per)}
        f1_scores["macro_avg"]    = round(float(f1_score(all_labels, all_preds, average="macro",    zero_division=0)), 4)
        f1_scores["weighted_avg"] = round(float(f1_score(all_labels, all_preds, average="weighted", zero_division=0)), 4)

        # Confusion matrix  [[TN...], ...] shape (n_classes, n_classes)
        cm = sk_cm(all_labels, all_preds, labels=list(range(len(SKIN_CLASSES))))
        confusion_matrix = cm.tolist()

        # Per-class precision, recall, f1, support
        precision, recall, f1, support = precision_recall_fscore_support(
            all_labels, all_preds,
            labels=list(range(len(SKIN_CLASSES))),
            zero_division=0
        )
        for i, cls in enumerate(SKIN_CLASSES):
            classification_report_data[cls] = {
                "precision": round(float(precision[i]), 4),
                "recall":    round(float(recall[i]),    4),
                "f1_score":  round(float(f1[i]),        4),
                "support":   int(support[i]),
            }
        classification_report_data["accuracy"] = round(float(accuracy_score(all_labels, all_preds)), 4)
        classification_report_data["macro_avg"] = {
            "precision": round(float(precision.mean()), 4),
            "recall":    round(float(recall.mean()),    4),
            "f1_score":  round(float(f1_scores["macro_avg"]), 4),
            "support":   int(sum(support)),
        }

        logger.info("Confusion matrix computed. Val accuracy: %.4f", classification_report_data["accuracy"])
    except Exception as e:
        logger.warning("Metrics computation failed: %s", e)

    final = {
        "val_loss":                round(val_loss, 4),
        "val_accuracy":            round(val_acc, 4),
        "f1_scores":               f1_scores,
        "epoch_logs":              progress_cb.epoch_logs if progress_cb else [],
        "confusion_matrix":        confusion_matrix,
        "classification_report":   classification_report_data,
    }

    if progress_queue:
        progress_queue.put({"status": "done", **final}, block=False)

    return final


# Keep async wrapper for backward compatibility
async def train_model(
    dataset_dir: str,
    epochs: int = 20,
    batch_size: int = 32,
    learning_rate: float = 0.001,
    progress_queue=None,
) -> Dict[str, Any]:
    import asyncio
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(
        None,
        lambda: train_model_sync(dataset_dir, epochs, batch_size, learning_rate, progress_queue)
    )


def _export_onnx(model):
    import torch
    model.eval()
    # ONNX expects NHWC input (same as Keras convention used in this model)
    dummy = torch.zeros(1, 3, IMG_SIZE, IMG_SIZE)
    torch.onnx.export(
        model, dummy, ONNX_PATH,
        input_names=["input"], output_names=["output"],
        dynamic_axes={"input": {0: "batch"}, "output": {0: "batch"}},
        opset_version=11,
    )
    logger.info("ONNX model exported to %s", ONNX_PATH)


TEMPERATURE_PATH = "models/temperature.npy"

def _calibrate_temperature(model, val_loader, device):
    """
    Find optimal temperature T on validation set using LBFGS.
    Saves T to models/temperature.npy so inference can use it.
    """
    import torch, torch.nn as nn, torch.nn.functional as F

    model.eval()
    all_logits, all_labels = [], []
    with torch.no_grad():
        for imgs, labels in val_loader:
            all_logits.append(model(imgs.to(device)))
            all_labels.append(labels.to(device))

    logits_t = torch.cat(all_logits).cpu()
    labels_t = torch.cat(all_labels).cpu()

    T = nn.Parameter(torch.ones(1) * 1.5)
    optimizer = torch.optim.LBFGS([T], lr=0.05, max_iter=200)
    criterion = nn.CrossEntropyLoss()

    def step():
        optimizer.zero_grad()
        loss = criterion(logits_t / T.clamp(min=0.01), labels_t)
        loss.backward()
        return loss

    optimizer.step(step)

    t_val = float(T.item())
    t_val = max(0.1, min(t_val, 3.0))  # clamp to sane range
    np.save(TEMPERATURE_PATH, np.array([t_val], dtype=np.float32))
    logger.info("Calibrated temperature T=%.4f saved to %s", t_val, TEMPERATURE_PATH)

    # Log calibration quality
    probs_raw = F.softmax(logits_t, dim=1)
    probs_cal = F.softmax(logits_t / t_val, dim=1)
    conf_raw  = probs_raw.max(dim=1).values.mean().item()
    conf_cal  = probs_cal.max(dim=1).values.mean().item()
    acc       = (probs_cal.argmax(dim=1) == labels_t).float().mean().item()
    logger.info("Calibration: T=%.4f | raw_conf=%.1f%% → cal_conf=%.1f%% | acc=%.1f%%",
                t_val, conf_raw * 100, conf_cal * 100, acc * 100)
    return t_val


def _load_temperature() -> float:
    """Load calibrated temperature, default 1.0 if not found."""
    if os.path.exists(TEMPERATURE_PATH):
        try:
            return float(np.load(TEMPERATURE_PATH)[0])
        except Exception:
            pass
    return 1.0


# ──────────────────────────────────────────────
# Inference (ONNX Runtime)
# ──────────────────────────────────────────────

_ort_session = None


def load_model():
    global _ort_session
    if _ort_session is not None:
        return _ort_session
    if os.path.exists(ONNX_PATH):
        try:
            import onnxruntime as ort
            _ort_session = ort.InferenceSession(
                ONNX_PATH, providers=["CPUExecutionProvider"]
            )
            logger.info("ONNX model loaded from %s", ONNX_PATH)
        except Exception as e:
            logger.error("Failed to load ONNX model: %s", e)
    return _ort_session


def reload_model():
    global _ort_session
    _ort_session = None
    return load_model()


def preprocess_image(image_bytes: bytes) -> np.ndarray:
    from PIL import Image, ImageOps
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    img = ImageOps.exif_transpose(img)
    img = img.resize((IMG_SIZE, IMG_SIZE), Image.LANCZOS)
    arr = np.array(img, dtype=np.float32)   # (H,W,3) [0,255] NHWC
    arr = np.expand_dims(arr, axis=0)       # (1,H,W,3)
    return arr


def predict(image_bytes: bytes) -> Dict[str, Any]:
    session = load_model()
    if session is None:
        raise ValueError("Model belum ditraining. Silakan training model terlebih dahulu.")

    arr = preprocess_image(image_bytes)
    input_name = session.get_inputs()[0].name
    logits = session.run(None, {input_name: arr})[0][0]  # shape (4,)

    # Apply calibrated temperature scaling
    T = _load_temperature()
    scaled = logits / T
    exp_s  = np.exp(scaled - np.max(scaled))
    predictions = exp_s / exp_s.sum()

    predicted_idx   = int(np.argmax(predictions))
    predicted_class = SKIN_CLASSES[predicted_idx]
    confidence      = float(predictions[predicted_idx])

    all_scores = {cls: round(float(s), 4) for cls, s in zip(SKIN_CLASSES, predictions)}

    return {
        "class":      predicted_class,
        "confidence": round(confidence, 4),
        "all_scores": all_scores,
    }

