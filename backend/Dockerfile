FROM python:3.13.18-slim-trixie AS build

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

COPY requirements.txt /build/requirements.txt
RUN python -m venv /opt/venv \
    && /opt/venv/bin/pip install -r /build/requirements.txt

FROM python:3.13.18-slim-trixie

ENV PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PG_ENV=production \
    PG_STORAGE_DIR=/data

RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin privacyguard \
    && mkdir /data \
    && chown privacyguard:privacyguard /data

COPY --from=build /opt/venv /opt/venv
WORKDIR /app
COPY app ./app

USER privacyguard
EXPOSE 8000
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"]

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", \
     "--no-proxy-headers", "--no-server-header", "--no-access-log"]
