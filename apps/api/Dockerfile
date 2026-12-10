FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/apps/api

WORKDIR /app

# Install curl for build-time Cliopatria open dataset ingestion
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Install Python GIS & FastAPI dependencies
COPY apps/api/requirements.txt /app/apps/api/requirements.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r /app/apps/api/requirements.txt

# Copy backend & ETL pipeline source
COPY apps/api /app/apps/api
COPY packages/etl /app/packages/etl

# Download real Cliopatria dataset and build chronological epoch chunks into the image,
# then delete raw zip to keep the Railway container image compact.
RUN mkdir -p /app/packages/etl/raw \
    && curl -fsSL -o /app/packages/etl/raw/cliopatria.geojson.zip \
       "https://raw.githubusercontent.com/Seshat-Global-History-Databank/cliopatria/main/cliopatria.geojson.zip" \
    && python /app/packages/etl/build_seed_dataset.py \
    && rm -rf /app/packages/etl/raw

# Default persistent volume directory (mount Railway Volume at /data)
RUN mkdir -p /data

WORKDIR /app/apps/api
EXPOSE 8000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
