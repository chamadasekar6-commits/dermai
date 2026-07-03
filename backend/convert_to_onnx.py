"""
Convert dermai_mobilenetv2.keras to ONNX via PyTorch.
Maps weights by matching shapes between Keras and PyTorch layer sequences.
"""

import zipfile, io, os, re
import numpy as np
import h5py
import torch
import torch.nn as nn
import torchvision.models as tvm

KERAS_MODEL = "models/dermai_mobilenetv2.keras"
ONNX_OUT    = "models/dermai_mobilenetv2.onnx"
NUM_CLASSES = 4

# ── 1. Read all weights ──────────────────────────────────────────────────────
with zipfile.ZipFile(KERAS_MODEL, "r") as z:
    raw = z.read("model.weights.h5")

weights = {}
def collect(name, obj):
    if isinstance(obj, h5py.Dataset) and obj.shape:
        weights[name] = obj[:]

with h5py.File(io.BytesIO(raw), "r") as f:
    f.visititems(collect)

print(f"Loaded {len(weights)} tensors")

def natural_key(s):
    return [int(p) if p.isdigit() else p for p in re.split(r'(\d+)', s)]

# ── 2. Separate regular and depthwise conv lists (sorted numerically) ────────
regular_convs = sorted([
    (k.rsplit("/vars/",1)[0], weights[k])
    for k in weights
    if re.search(r'/conv2d(_\d+)?/vars/0$', k)
], key=lambda x: natural_key(x[0]))

dw_convs = sorted([
    (k.rsplit("/vars/",1)[0], weights[k])
    for k in weights
    if re.search(r'/depthwise_conv2d(_\d+)?/vars/0$', k)
], key=lambda x: natural_key(x[0]))

bn_prefixes = sorted(set(
    k.rsplit("/vars/",1)[0]
    for k in weights
    if re.search(r'batch_normalization(_\d+)?/vars/0$', k)
    and 'functional' in k  # only backbone BNs
), key=natural_key)

print(f"Regular convs: {len(regular_convs)}, Depthwise convs: {len(dw_convs)}, BNs: {len(bn_prefixes)}")

# ── 3. Build model ───────────────────────────────────────────────────────────
class DermAI(nn.Module):
    def __init__(self):
        super().__init__()
        base = tvm.mobilenet_v2(weights=None)
        self.features = base.features
        self.pool  = nn.AdaptiveAvgPool2d(1)
        self.drop1 = nn.Dropout(0.4)
        self.fc1   = nn.Linear(1280, 512)
        self.bn1   = nn.BatchNorm1d(512)
        self.drop2 = nn.Dropout(0.3)
        self.fc2   = nn.Linear(512, 256)
        self.fc3   = nn.Linear(256, NUM_CLASSES)

    def forward(self, x):
        x = x / 127.5 - 1.0
        x = self.features(x)
        x = self.pool(x).flatten(1)
        x = self.drop1(x)
        x = self.bn1(torch.relu(self.fc1(x)))
        x = self.drop2(x)
        x = torch.relu(self.fc2(x))
        x = self.fc3(x)
        return x  # return raw logits, softmax applied at inference time

model = DermAI()

# ── 4. Load head weights ─────────────────────────────────────────────────────
with torch.no_grad():
    model.fc1.weight.copy_(torch.tensor(weights["layers/dense/vars/0"].T))
    model.fc1.bias.copy_(torch.tensor(weights["layers/dense/vars/1"]))
    model.bn1.weight.copy_(torch.tensor(weights["layers/batch_normalization/vars/0"]))
    model.bn1.bias.copy_(torch.tensor(weights["layers/batch_normalization/vars/1"]))
    model.bn1.running_mean.copy_(torch.tensor(weights["layers/batch_normalization/vars/2"]))
    model.bn1.running_var.copy_(torch.tensor(weights["layers/batch_normalization/vars/3"]))
    model.fc2.weight.copy_(torch.tensor(weights["layers/dense_1/vars/0"].T))
    model.fc2.bias.copy_(torch.tensor(weights["layers/dense_1/vars/1"]))
    model.fc3.weight.copy_(torch.tensor(weights["layers/dense_2/vars/0"].T))
    model.fc3.bias.copy_(torch.tensor(weights["layers/dense_2/vars/1"]))
print("Loaded head weights (fc1, bn1, fc2, fc3)")

# ── 5. Map backbone convs by iterating PyTorch layers in order ───────────────
pt_convs, pt_bns = [], []
for m in model.features.modules():
    if isinstance(m, nn.Conv2d):
        pt_convs.append(m)
    elif isinstance(m, nn.BatchNorm2d):
        pt_bns.append(m)

# Use separate iterators for regular and depthwise
reg_iter = iter(regular_convs)
dw_iter  = iter(dw_convs)

mapped_conv = 0
for pt in pt_convs:
    try:
        if pt.groups > 1:
            # depthwise conv
            prefix, w = next(dw_iter)
            # Keras dw: (H,W,in,1) -> PyTorch: (in,1,H,W)
            w_pt = np.transpose(w, (2, 3, 0, 1))
        else:
            prefix, w = next(reg_iter)
            # Keras: (H,W,in,out) -> PyTorch: (out,in,H,W)
            w_pt = np.transpose(w, (3, 2, 0, 1))

        if tuple(pt.weight.shape) == tuple(w_pt.shape):
            with torch.no_grad():
                pt.weight.copy_(torch.tensor(w_pt.copy()))
            mapped_conv += 1
        else:
            print(f"  Shape mismatch: PT {tuple(pt.weight.shape)} vs Keras {tuple(w_pt.shape)} ({prefix})")
    except StopIteration:
        break

# Map BN
mapped_bn = 0
for pt, prefix in zip(pt_bns, bn_prefixes):
    g = weights.get(prefix+"/vars/0")
    b = weights.get(prefix+"/vars/1")
    m = weights.get(prefix+"/vars/2")
    v = weights.get(prefix+"/vars/3")
    if any(x is None for x in [g,b,m,v]) or pt.weight.shape[0] != g.shape[0]:
        continue
    with torch.no_grad():
        pt.weight.copy_(torch.tensor(g))
        pt.bias.copy_(torch.tensor(b))
        pt.running_mean.copy_(torch.tensor(m))
        pt.running_var.copy_(torch.tensor(v))
    mapped_bn += 1

print(f"Mapped {mapped_conv}/{len(pt_convs)} conv, {mapped_bn}/{len(pt_bns)} BN")

# ── 6. Export ────────────────────────────────────────────────────────────────
model.eval()
dummy = torch.zeros(1, 3, 224, 224)
torch.onnx.export(
    model, dummy, ONNX_OUT,
    input_names=["input"], output_names=["output"],
    dynamic_axes={"input":{0:"batch"},"output":{0:"batch"}},
    opset_version=11,
)
print(f"Saved: {ONNX_OUT}")

# ── 7. Verify ────────────────────────────────────────────────────────────────
import onnxruntime as ort
sess = ort.InferenceSession(ONNX_OUT, providers=["CPUExecutionProvider"])
out = sess.run(None, {"input": np.zeros((1,3,224,224), dtype=np.float32)})[0]
classes = ["normal","kering","berminyak","berjerawat"]
print(f"Scores: {dict(zip(classes, out[0].round(4)))}")
print("Done!")
