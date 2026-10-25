"""
Download ML models + ESCO data from a private Hugging Face repo at container start.

Used by deploy/azure (the image ships code only). No-op when the assets already
exist locally or when MODELS_REPO is not set.
"""

import os
import sys

from app.ml.paths import ESCO_DIR, SENTENCE_BERT_PATH


def main() -> None:
    repo = os.getenv("MODELS_REPO")
    if os.path.isdir(SENTENCE_BERT_PATH) and os.path.isdir(ESCO_DIR):
        print("ML assets present", flush=True)
        return
    if not repo:
        print("MODELS_REPO not set and ML assets missing — scoring will fail", file=sys.stderr, flush=True)
        return
    from huggingface_hub import snapshot_download

    target = os.path.dirname(os.getenv("ML_MODELS_DIR", "").rstrip("/")) or "/home/user/ml-assets"
    print(f"Downloading ML assets from {repo} → {target}", flush=True)
    snapshot_download(repo, repo_type="model", local_dir=target, token=os.getenv("HF_TOKEN"))
    print("ML assets ready", flush=True)


if __name__ == "__main__":
    main()
