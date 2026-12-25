FROM nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    FASHN_WEIGHTS_DIR=/models/fashn-vton

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3.11 python3.11-venv python3-pip git libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY upstream /opt/fashn-vton
RUN python3.11 -m pip install --only-binary=:all: --upgrade pip==26.1.1 \
    && python3.11 -m pip install --only-binary=:all: \
        fastapi==0.162.5 \
        "uvicorn[standard]==0.54.0" \
        python-multipart==0.0.9 \
        Pillow==12.3.0 \
        torch==2.14.1 \
        torchvision==0.29.2 \
    && python3.11 -m pip install --only-binary=:all: /opt/fashn-vton

COPY app.py ./app.py
RUN mkdir -p /models/fashn-vton \
    && python3.11 /opt/fashn-vton/scripts/download_weights.py --weights-dir /models/fashn-vton \
    && useradd --system --create-home --uid 10001 appuser \
    && chown -R appuser:appuser /models/fashn-vton /app

USER appuser
EXPOSE 8000
CMD ["python3.11", "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
