"""Filesystem locations for ML models and datasets (overridable via env)."""

import os

ML_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.getenv("ML_MODELS_DIR", os.path.join(ML_DIR, "models"))
DATA_DIR = os.getenv("ML_DATA_DIR", os.path.join(ML_DIR, "data"))

SENTENCE_BERT_PATH = os.path.join(MODELS_DIR, "sentence_bert_onnx")
QA_MODEL_ONNX_PATH = os.path.join(MODELS_DIR, "local_qa_model_onnx")
QA_MODEL_PT_PATH = os.path.join(MODELS_DIR, "local_qa_model")
ESCO_DIR = os.path.join(DATA_DIR, "esco")


def installed_spacy_model() -> str:
    """Prefer the large English model when installed, else the small one (never downloads)."""
    import importlib.util

    preferred = os.getenv("SPACY_MODEL")
    candidates = [preferred] if preferred else ["en_core_web_lg", "en_core_web_md", "en_core_web_sm"]
    for name in candidates:
        if name and importlib.util.find_spec(name) is not None:
            return name
    return "en_core_web_sm"
