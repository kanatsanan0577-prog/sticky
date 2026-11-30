FROM node:24-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    YOLO_CONFIG_DIR=/tmp/Ultralytics \
    YOLO_PYTHON=/opt/yolo-venv/bin/python \
    YOLO_SCRIPT=/app/backend/yolo/detect_yolo.py \
    YOLO_WEIGHTS=/app/backend/yolo/best.pt

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       python3 python3-venv libgl1 libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/yolo-venv

WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
COPY docker-deploy/backend/requirements-yolo.txt ./requirements-yolo.txt

RUN npm ci \
    && /opt/yolo-venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/yolo-venv/bin/pip install --no-cache-dir torch torchvision \
       --index-url https://download.pytorch.org/whl/cpu \
    && /opt/yolo-venv/bin/pip install --no-cache-dir -r requirements-yolo.txt

COPY backend/ ./
COPY docker-deploy/backend/src/main.ts ./src/main.ts
COPY docker-deploy/backend/yolo/ ./yolo/

RUN npm run build

ENV NODE_ENV=production
EXPOSE 4000

CMD ["sh", "-c", "npm run prisma:deploy && npm run start"]
