FROM node:24-alpine AS frontend
WORKDIR /web
COPY web/package.json web/pnpm-lock.yaml ./
RUN npx --yes pnpm@11.25.0 install --frozen-lockfile
COPY web/ ./
RUN npx --yes pnpm@11.25.0 build

FROM python:3.12-slim-trixie AS inference
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL --retry 3 https://github.com/ggml-org/llama.cpp/releases/download/b6500/llama-b6500-bin-ubuntu-x64.zip -o /tmp/llama.zip \
    && echo '716803084e565fe779bc2d01ea576c418be141f8fabac97509bc6d7c3cd786b2  /tmp/llama.zip' | sha256sum -c - \
    && unzip -q /tmp/llama.zip -d /tmp/llama \
    && mkdir -p /opt/llama /opt/models \
    && cp /tmp/llama/build/bin/llama-server /tmp/llama/build/bin/*.so* /opt/llama/ \
    && rm -rf /tmp/llama /tmp/llama.zip
RUN curl -fsSL --retry 3 https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/12145bd1d629190a4d44254073650877954d02c9/qwen2.5-0.5b-instruct-q4_k_m.gguf -o /opt/models/patient.gguf \
    && echo '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db  /opt/models/patient.gguf' | sha256sum -c -

FROM python:3.12-slim-trixie
RUN apt-get update && apt-get install -y --no-install-recommends libcurl4t64 libgomp1 && rm -rf /var/lib/apt/lists/*
COPY --from=inference /opt/llama /opt/llama
COPY --from=inference /opt/models /opt/models
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY api ./api
COPY app.py railway_app.py railway-start.py ./
COPY --from=frontend /web/dist ./public
ENV DATABASE_PATH=/data/clinicforge.sqlite3 PYTHONUNBUFFERED=1
CMD ["python", "railway-start.py"]
