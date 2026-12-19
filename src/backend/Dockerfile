FROM python:3.13-slim AS backend

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY pyproject.toml alembic.ini ./
COPY app ./app
COPY migrations ./migrations
COPY docker/with-database.sh /usr/local/bin/with-database
RUN pip install --no-cache-dir .
RUN sed -i 's/\r$//' /usr/local/bin/with-database

USER 1000:1000
ENTRYPOINT ["/bin/sh", "/usr/local/bin/with-database"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-proxy-headers"]

FROM backend AS admin
ENV FPGA_ADMIN_ASSETS_DIR=/usr/local/share/fpga-admin
COPY --from=admin_assets admin.html admin.css admin.js /usr/local/share/fpga-admin/

FROM backend AS api
