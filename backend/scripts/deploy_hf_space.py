"""
Deploy the backend to a Hugging Face Docker Space.

    cd backend
    .venv/bin/hf auth login            # once, with a *write* token
    .venv/bin/python -m scripts.deploy_hf_space --space <user>/recruito-api --frontend-url https://<app>.vercel.app

Stages app code + the quantized ML models, uploads them, and stores keys from
backend/.env as private Space secrets (never in the repository).
"""

from __future__ import annotations

import argparse
import shutil
import tempfile
from pathlib import Path

from dotenv import dotenv_values
from huggingface_hub import HfApi

BACKEND = Path(__file__).resolve().parents[1]
SPACE_TEMPLATE = BACKEND.parent / "deploy" / "hf-space"

SECRETS = ["SUPABASE_URL", "SUPABASE_KEY", "SUPABASE_SERVICE_ROLE_KEY", "GEMINI_API_KEY"]
SKIP_DIRS = {"__pycache__", ".pytest_cache"}
# The unquantized QA model (~500 MB) is never loaded when model_quantized.onnx exists
SKIP_FILES = {"model.onnx"}


def stage(target: Path) -> None:
    def ignore(directory: str, names: list[str]) -> set[str]:
        skipped = {n for n in names if n in SKIP_DIRS or n.endswith(".pyc")}
        if Path(directory).name == "local_qa_model_onnx":
            skipped |= SKIP_FILES & set(names)
        return skipped

    shutil.copytree(BACKEND / "app", target / "app", ignore=ignore)
    shutil.copy(BACKEND / "requirements.txt", target / "requirements.txt")
    for name in ("Dockerfile", "README.md"):
        shutil.copy(SPACE_TEMPLATE / name, target / name)
    (target / ".dockerignore").write_text("__pycache__\n*.pyc\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--space", required=True, help="e.g. username/recruito-api")
    parser.add_argument("--frontend-url", default="", help="Production frontend URL (for CORS)")
    parser.add_argument("--cors-regex", default=r"https://.*\.vercel\.app", help="Extra allowed origins (regex)")
    parser.add_argument("--skip-upload", action="store_true", help="Only update secrets/variables")
    args = parser.parse_args()

    api = HfApi()
    print("Signed in to Hugging Face as", api.whoami()["name"])
    api.create_repo(args.space, repo_type="space", space_sdk="docker", private=False, exist_ok=True)

    env = dotenv_values(BACKEND / ".env")
    missing = [k for k in SECRETS if not env.get(k)]
    if missing:
        raise SystemExit(f"Missing in backend/.env: {', '.join(missing)}")
    for key in SECRETS:
        api.add_space_secret(args.space, key, env[key])
    variables = {
        "GEMINI_MODEL": env.get("GEMINI_MODEL") or "gemini-3.5-flash",
        "DEBUG": "false",
        "CORS_ORIGIN_REGEX": args.cors_regex,
    }
    if args.frontend_url:
        variables["FRONTEND_URL"] = args.frontend_url.rstrip("/")
    for key, value in variables.items():
        api.add_space_variable(args.space, key, value)
    print("Secrets and variables set:", ", ".join(SECRETS + list(variables)))

    if not args.skip_upload:
        with tempfile.TemporaryDirectory() as tmp:
            stage(Path(tmp))
            size = sum(f.stat().st_size for f in Path(tmp).rglob("*") if f.is_file()) / 1e6
            print(f"Uploading {size:.0f} MB…")
            api.upload_folder(folder_path=tmp, repo_id=args.space, repo_type="space",
                              commit_message="Deploy Recruito API")
    owner, name = args.space.split("/")
    print(f"\nSpace: https://huggingface.co/spaces/{args.space}")
    print(f"API:   https://{owner}-{name}.hf.space  (build takes ~5–10 min)".replace("_", "-").lower())


if __name__ == "__main__":
    main()
