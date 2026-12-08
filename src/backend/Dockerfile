FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY pyproject.toml alembic.ini ./
COPY app ./app
COPY migrations ./migrations
COPY docker/with-database.sh /usr/local/bin/with-database
RUN pip install --no-cache-dir .

USER 1000:1000
ENTRYPOINT ["/bin/sh", "/usr/local/bin/with-database"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-proxy-headers"]
