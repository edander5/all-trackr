FROM python:3.12-slim-bookworm

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements-runtime.txt ./
RUN pip install --no-cache-dir -r requirements-runtime.txt
COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app

USER 1000:1000
CMD ["sh", "-c", "alembic current --check-heads && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
