# Recruito API — Azure Container Apps image (code only).
# ML models/data are downloaded from a private Hugging Face repo at startup
# (see app/ml/fetch_assets.py), keeping the build context ~1 MB.
FROM python:3.12-slim

RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH PYTHONUNBUFFERED=1 PYTHONPATH=/home/user/app \
    ML_MODELS_DIR=/home/user/ml-assets/models ML_DATA_DIR=/home/user/ml-assets/data
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir --user --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt \
    && python -m spacy download en_core_web_sm

COPY --chown=user . .

EXPOSE 7860
CMD ["sh", "-c", "python -m app.ml.fetch_assets && exec uvicorn app.main:app --host 0.0.0.0 --port 7860 --proxy-headers --forwarded-allow-ips '*'"]
