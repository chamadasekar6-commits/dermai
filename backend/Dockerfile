FROM python:3.11-slim

WORKDIR /app

# System dependencies for Pillow & ONNX
RUN apt-get update && apt-get install -y \
    libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Use production requirements (no TensorFlow/PyTorch)
COPY requirements.prod.txt .
RUN pip install --no-cache-dir -r requirements.prod.txt

COPY . .

RUN mkdir -p uploads/dataset uploads/predict models

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
