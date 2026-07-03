"""
Full training script - tanpa label smoothing, dengan calibration.
Jalankan manual: python train_full.py
Estimasi waktu: ~20-30 menit (20 epoch di CPU)
"""
import os, sys, time, torch, torch.nn as nn, torch.nn.functional as F
import torchvision.models as tvm
import numpy as np
from torchvision import datasets, transforms
from torch.utils.data import DataLoader, random_split

IMG_SIZE   = 224
# Alphabetical order matching torchvision ImageFolder auto-detection
CLASSES    = ['berjerawat', 'berminyak', 'kering', 'normal']
EPOCHS     = 20
BATCH_SIZE = 16
LR         = 0.001
DATASET    = 'uploads/dataset'


# ── Model ────────────────────────────────────
class DermAIModel(nn.Module):
    def __init__(self):
        super().__init__()
        import ssl
        ssl._create_default_https_context = ssl._create_unverified_context
        base = tvm.mobilenet_v2(weights='IMAGENET1K_V1')
        self.features = base.features
        self.pool     = nn.AdaptiveAvgPool2d(1)
        # Lighter head - less dropout = sharper logits
        self.head     = nn.Sequential(
            nn.Dropout(0.3),
            nn.Linear(1280, 256),
            nn.ReLU(inplace=True),
            nn.Dropout(0.2),
            nn.Linear(256, len(CLASSES)),
        )

    def forward(self, x):
        x = x / 127.5 - 1.0   # [0,255] → [-1,1]
        x = self.features(x)
        x = self.pool(x).flatten(1)
        return self.head(x)


# ── Data ─────────────────────────────────────
class SubsetDS(torch.utils.data.Dataset):
    def __init__(self, dataset, indices, transform):
        self.dataset   = dataset
        self.indices   = list(indices)
        self.transform = transform

    def __len__(self):
        return len(self.indices)

    def __getitem__(self, idx):
        from PIL import Image as PILImage
        img_path, label = self.dataset.imgs[self.indices[idx]]
        image = PILImage.open(img_path).convert('RGB')
        return self.transform(image), label


train_tf = transforms.Compose([
    transforms.Resize((256, 256)),
    transforms.RandomCrop(IMG_SIZE),
    transforms.RandomHorizontalFlip(0.5),
    transforms.RandomRotation(25),
    transforms.ColorJitter(brightness=0.35, contrast=0.35, saturation=0.25, hue=0.08),
    transforms.RandomPerspective(distortion_scale=0.15, p=0.3),
    transforms.ToTensor(),
    transforms.Lambda(lambda x: x * 255),
])
val_tf = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(),
    transforms.Lambda(lambda x: x * 255),
])

full_ds  = datasets.ImageFolder(DATASET)
n_val    = int(len(full_ds) * 0.2)
n_train  = len(full_ds) - n_val
train_i, val_i = random_split(range(len(full_ds)), [n_train, n_val],
                               generator=torch.Generator().manual_seed(42))

train_ds = SubsetDS(full_ds, train_i, train_tf)
val_ds   = SubsetDS(full_ds, val_i,   val_tf)

train_loader = DataLoader(train_ds, batch_size=BATCH_SIZE, shuffle=True,  num_workers=0)
val_loader   = DataLoader(val_ds,   batch_size=BATCH_SIZE, shuffle=False, num_workers=0)

print(f"Dataset: {n_train} train / {n_val} val  ({len(CLASSES)} classes)")

# ── Model + Optimizer ─────────────────────────
model = DermAIModel()
for p in model.features.parameters():
    p.requires_grad = False

optimizer  = torch.optim.AdamW(
    filter(lambda p: p.requires_grad, model.parameters()),
    lr=LR, weight_decay=1e-4
)
# No label smoothing — keep logits sharp for accurate confidence
criterion  = nn.CrossEntropyLoss()
PHASE1     = min(8, EPOCHS // 2)
scheduler  = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=PHASE1, eta_min=1e-6)

best_val_acc = 0.0
start = time.time()

print(f"Training {EPOCHS} epochs  (Phase1: {PHASE1} frozen, Phase2: fine-tune top layers)")
print("-" * 70)


def run_epoch(loader, training=True):
    model.train(training)
    total_loss, correct, total = 0.0, 0, 0
    ctx = torch.enable_grad() if training else torch.no_grad()
    with ctx:
        for imgs, labels in loader:
            if training:
                optimizer.zero_grad()
            out  = model(imgs)
            loss = criterion(out, labels)
            if training:
                loss.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                optimizer.step()
            total_loss += loss.item() * len(imgs)
            correct    += (out.argmax(1) == labels).sum().item()
            total      += len(imgs)
    return total_loss / total, correct / total


for epoch in range(EPOCHS):
    if epoch == PHASE1:
        # Unfreeze last 10 MobileNetV2 blocks for fine-tuning
        layers = list(model.features.children())
        for layer in layers[-10:]:
            for p in layer.parameters():
                p.requires_grad = True
        optimizer = torch.optim.AdamW(
            filter(lambda p: p.requires_grad, model.parameters()),
            lr=LR * 0.05, weight_decay=1e-4
        )
        remaining = EPOCHS - PHASE1
        scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=remaining, eta_min=1e-7)
        print(f"  >> Phase 2: unfreezing top 10 layers, lr={LR*0.05:.6f}")

    t_loss, t_acc = run_epoch(train_loader, training=True)
    v_loss, v_acc = run_epoch(val_loader,   training=False)
    scheduler.step()

    if v_acc > best_val_acc:
        best_val_acc = v_acc
        torch.save(model.state_dict(), 'models/best_model.pt')
        marker = " ← best"
    else:
        marker = ""

    elapsed = time.time() - start
    eta     = elapsed / (epoch + 1) * (EPOCHS - epoch - 1)
    print(f"  Epoch {epoch+1:2d}/{EPOCHS} | "
          f"train={t_acc:.1%} loss={t_loss:.4f} | "
          f"val={v_acc:.1%} loss={v_loss:.4f} | "
          f"ETA {eta/60:.1f}min{marker}", flush=True)

# ── Export ONNX ────────────────────────────────
print("\nLoading best checkpoint ...")
model.load_state_dict(torch.load('models/best_model.pt', map_location='cpu'))
model.eval()

class NHWCWrapper(nn.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m
    def forward(self, x):
        return self.m(x.permute(0, 3, 1, 2))

wrapped = NHWCWrapper(model)
wrapped.eval()

dummy = torch.zeros(1, 224, 224, 3)
torch.onnx.export(
    wrapped, dummy, 'models/dermai_v3.onnx',
    input_names=['input'], output_names=['output'],
    dynamic_axes={'input': {0: 'batch'}, 'output': {0: 'batch'}},
    opset_version=11,
)
print("ONNX exported -> models/dermai_v3.onnx")

# ── Temperature Calibration ─────────────────────
print("\nCalibrating temperature ...")
all_logits, all_labels = [], []
with torch.no_grad():
    for imgs, labels in val_loader:
        all_logits.append(model(imgs))
        all_labels.append(labels)

logits_t = torch.cat(all_logits)
labels_t = torch.cat(all_labels)

T = nn.Parameter(torch.ones(1) * 1.5)
opt = torch.optim.LBFGS([T], lr=0.05, max_iter=300)
loss_fn = nn.CrossEntropyLoss()

def step():
    opt.zero_grad()
    loss = loss_fn(logits_t / T.clamp(min=0.05), labels_t)
    loss.backward()
    return loss

opt.step(step)
T_val = float(T.clamp(0.1, 3.0).item())

probs_raw = F.softmax(logits_t, dim=1)
probs_cal = F.softmax(logits_t / T_val, dim=1)
conf_raw  = probs_raw.max(1).values.mean().item()
conf_cal  = probs_cal.max(1).values.mean().item()
acc_final = (probs_cal.argmax(1) == labels_t).float().mean().item()

np.save('models/temperature.npy', np.array([T_val], dtype=np.float32))
print(f"T={T_val:.4f} | conf: {conf_raw:.1%} -> {conf_cal:.1%} | acc={acc_final:.1%}")
print(f"Temperature saved -> models/temperature.npy")

# ── Summary ────────────────────────────────────
total_time = time.time() - start
print("\n" + "=" * 70)
print(f"SELESAI dalam {total_time/60:.1f} menit")
print(f"Best val accuracy : {best_val_acc:.1%}")
print(f"Final val accuracy: {acc_final:.1%}")
print(f"Avg confidence    : {conf_cal:.1%}")
print(f"Temperature T     : {T_val:.4f}")
print("=" * 70)
print("Restart backend untuk menggunakan model baru!")
