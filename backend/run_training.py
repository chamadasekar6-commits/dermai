"""
Script untuk melatih ulang model DermAI dengan pipeline yang ditingkatkan.
Jalankan: python run_training.py
"""
import sys
import time
import queue

print("=" * 50)
print("DermAI Training Script")
print("=" * 50)

from app.services.cnn_service import train_model_sync

q = queue.SimpleQueue()
start = time.time()

print("Memulai training dengan 15 epoch...")
print("Pipeline: Augmentasi agresif + AdamW + Label Smoothing + Cosine LR")
print("-" * 50)

result = train_model_sync(
    dataset_dir="uploads/dataset",
    epochs=15,
    batch_size=16,
    learning_rate=0.001,
    progress_queue=q,
)

elapsed = time.time() - start
val_acc = result["val_accuracy"]
print("-" * 50)
print(f"Training selesai dalam {elapsed:.0f} detik")
print(f"Val Accuracy terbaik: {val_acc * 100:.2f}%")
print(f"F1 Scores: {result['f1_scores']}")
print()
print("5 epoch terakhir:")
for log in result["epoch_logs"][-5:]:
    ep = log["epoch"]
    ta = log["accuracy"] * 100
    va = log["val_accuracy"] * 100
    tl = log["loss"]
    vl = log["val_loss"]
    print(f"  Epoch {ep:2d}: train_acc={ta:.1f}%  val_acc={va:.1f}%  train_loss={tl:.4f}  val_loss={vl:.4f}")

print()
print("Model ONNX sudah diperbarui di models/dermai_v3.onnx")
print("Restart backend untuk menggunakan model baru.")
