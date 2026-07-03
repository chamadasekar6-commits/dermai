# 🧬 DermAI — Sistem Klasifikasi Kulit Wajah

Sistem web berbasis AI untuk klasifikasi jenis kulit wajah menggunakan **CNN MobileNetV2** (TensorFlow/Keras), dengan backend **FastAPI** dan frontend **React**.

---

## 📁 Struktur Proyek

```
dermai/
├── backend/
│   ├── app/
│   │   ├── main.py                 # Entry point FastAPI
│   │   ├── core/
│   │   │   ├── config.py           # Konfigurasi (env vars)
│   │   │   ├── database.py         # SQLAlchemy async + seed
│   │   │   └── security.py         # JWT + password hash
│   │   ├── api/
│   │   │   ├── auth.py             # Login, register, /me
│   │   │   ├── predict.py          # POST /predict (CNN inference)
│   │   │   ├── dataset.py          # CRUD dataset gambar
│   │   │   ├── training.py         # Training + SSE stream
│   │   │   └── treatment.py        # CRUD knowledge base
│   │   ├── models/
│   │   │   └── __init__.py         # ORM: User, Dataset, Treatment, Prediction
│   │   └── services/
│   │       └── cnn_service.py      # MobileNetV2 builder, trainer, predictor
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env.example
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx                 # Router utama
│   │   ├── main.jsx
│   │   ├── index.css               # Global styles
│   │   ├── context/
│   │   │   └── AuthContext.jsx     # Global auth state
│   │   ├── services/
│   │   │   └── api.js              # Semua API calls (axios)
│   │   ├── pages/
│   │   │   ├── UserPage.jsx        # Upload & prediksi
│   │   │   ├── AdminPage.jsx       # Panel admin
│   │   │   └── LoginPage.jsx       # Login & register
│   │   └── components/
│   │       ├── Navbar.jsx
│   │       └── admin/
│   │           ├── AdminDataset.jsx   # Manajemen dataset
│   │           ├── AdminTraining.jsx  # Training + SSE progress
│   │           └── AdminKnowledge.jsx # CRUD knowledge base
│   ├── package.json
│   ├── vite.config.js
│   ├── Dockerfile
│   └── nginx.conf
│
└── docker-compose.yml
```

---

## 🚀 Cara Menjalankan

### Opsi 1: Docker Compose (Direkomendasikan)

```bash
# Clone / ekstrak project
cd dermai

# Jalankan semua service
docker-compose up --build

# Akses:
# Frontend → http://localhost:3000
# API Docs → http://localhost:8000/docs
```

### Opsi 2: Manual (Development)

#### 1. Setup PostgreSQL

```bash
# Buat database
createdb dermai

# Atau gunakan Docker
docker run -d --name dermai-pg \
  -e POSTGRES_DB=dermai \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=password \
  -p 5432:5432 postgres:16-alpine
```

#### 2. Backend

```bash
cd backend

# Buat virtual environment
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Salin dan edit konfigurasi
cp .env.example .env

# Jalankan server
uvicorn app.main:app --reload --port 8000
```

#### 3. Frontend

```bash
cd frontend

# Install dependencies
npm install

# Jalankan dev server
npm run dev
# → http://localhost:3000
```

---

## 🔑 Akun Default

| Role  | Email               | Password   |
|-------|---------------------|------------|
| Admin | admin@dermai.id     | admin123   |

---

## 🧠 Alur Training CNN

1. **Admin login** → Panel Admin → Tab Dataset
2. **Upload gambar** untuk setiap kelas (penuaan, normal, kering, dermatitis, berminyak, berjerawat)
   - Minimal 50-100 gambar per kelas untuk hasil optimal
3. Panel Admin → Tab Training Model → **Klik "Mulai Training"**
4. Progress training tampil real-time via SSE (epoch, accuracy, loss)
5. Model otomatis tersimpan ke `models/dermai_mobilenetv2.h5`

### Arsitektur Model

```
Input (224×224×3)
    ↓
MobileNetV2 pretrained ImageNet (frozen)
    ↓
GlobalAveragePooling2D
    ↓
Dense(256, relu) + Dropout(0.5)
    ↓
Dense(6, softmax)  ← 6 kelas kulit
```

**Fase Training:**
- Phase 1 (5 epoch): Hanya classification head yang ditraining
- Phase 2 (sisa epoch): Fine-tuning 30 layer terakhir MobileNetV2

---

## 📡 API Endpoints

| Method | Endpoint                    | Deskripsi              | Auth       |
|--------|-----------------------------|------------------------|------------|
| POST   | /api/auth/login             | Login                  | -          |
| POST   | /api/auth/register          | Register user          | -          |
| GET    | /api/auth/me                | Profil user            | User       |
| POST   | /api/predict                | Prediksi kulit         | -/User     |
| GET    | /api/dataset                | List dataset           | Admin      |
| POST   | /api/dataset/upload         | Upload gambar          | Admin      |
| DELETE | /api/dataset/{id}           | Hapus gambar           | Admin      |
| POST   | /api/train/start            | Mulai training         | Admin      |
| GET    | /api/train/stream/{id}      | SSE progress           | Admin      |
| GET    | /api/train/status           | Status training        | Admin      |
| GET    | /api/treatment              | List knowledge base    | -          |
| POST   | /api/treatment              | Tambah treatment       | Admin      |
| PUT    | /api/treatment/{id}         | Update treatment       | Admin      |
| DELETE | /api/treatment/{id}         | Hapus treatment        | Admin      |

---

## 📊 Format Respons Prediksi

```json
{
  "prediction_id": 42,
  "class": "berjerawat",
  "confidence": 0.89,
  "all_scores": {
    "penuaan": 0.02,
    "normal": 0.03,
    "kering": 0.01,
    "dermatitis": 0.02,
    "berminyak": 0.03,
    "berjerawat": 0.89
  },
  "treatment": "Meso Acne",
  "alternatives": ["Chemical Peeling"],
  "description": "Kulit dengan jerawat aktif yang memerlukan penanganan khusus.",
  "label": "Berjerawat"
}
```

---

## 🗂 Kelas Kulit & Treatment

| Kelas            | Treatment Utama         | Alternatif              |
|------------------|-------------------------|-------------------------|
| Penuaan          | Facial Anti Aging       | DNA Salmon, Laser Glow  |
| Normal           | Facial Whitening        | Laser Glow              |
| Kering           | Facial Whitening        | Laser Glow              |
| Dermatitis Perioral | Terapi Topikal       | Terapi Sistemik         |
| Berminyak        | Facial Acne             | Acne Laser              |
| Berjerawat       | Meso Acne               | Chemical Peeling        |

---

## 💡 Tips Dataset

- Gunakan foto wajah dengan pencahayaan baik
- Resolusi minimal 224×224 pixel
- Variasikan angle dan kondisi kulit
- Minimal 100 gambar per kelas untuk akurasi >80%
- Augmentasi otomatis diterapkan: rotasi, flip, brightness, zoom

---

## ⚙️ Environment Variables

```env
# Backend (.env)
DATABASE_URL=postgresql+asyncpg://postgres:password@localhost:5432/dermai
SECRET_KEY=your-super-secret-key
DEBUG=false
EPOCHS=20
BATCH_SIZE=32
LEARNING_RATE=0.001
```
