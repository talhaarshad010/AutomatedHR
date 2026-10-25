"""
Deploy the backend to Azure Container Apps (works on an Azure for Students subscription).

    az login
    backend/.venv/bin/python deploy/deploy_azure.py --frontend-url https://<app>.vercel.app

Steps: ML assets → private HF repo; resource group; `az containerapp up --source` cloud build
(code only — ACR Tasks are blocked on student subscriptions); then secrets + 2 vCPU / 4 GiB, scale to zero.
Keys from backend/.env become Container App secrets (never baked into the image).
Re-running updates the app with a freshly built image.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from dotenv import dotenv_values  # noqa: E402

from scripts.deploy_hf_space import stage  # noqa: E402

SECRETS = {
    "supabase-url": "SUPABASE_URL",
    "supabase-key": "SUPABASE_KEY",
    "supabase-service-role-key": "SUPABASE_SERVICE_ROLE_KEY",
    "gemini-api-key": "GEMINI_API_KEY",
}


def az(*args: str, capture: bool = True, secret: bool = False) -> str:
    # `containerapp up` rejects --only-show-errors
    cmd = ["az", *args] + ([] if args[:2] == ("containerapp", "up") else ["--only-show-errors"])
    if not secret:
        print("  $ az", " ".join(a if len(a) < 80 else a[:77] + "…" for a in args[:6]), "…" if len(args) > 6 else "")
    result = subprocess.run(cmd, capture_output=capture, text=True)
    if result.returncode != 0:
        sys.exit(f"az {args[0]} {args[1] if len(args) > 1 else ''} failed:\n{result.stderr if capture else ''}")
    return (result.stdout or "").strip()


def upload_ml_assets(repo: str) -> str:
    """Push models + ESCO data to a private HF model repo (chunked, resumable uploads)."""
    from huggingface_hub import HfApi, get_token

    token = get_token()
    if not token:
        sys.exit("Run `backend/.venv/bin/hf auth login` first.")
    api = HfApi(token=token)
    api.create_repo(repo, repo_type="model", private=True, exist_ok=True)
    ml = ROOT / "backend" / "app" / "ml"
    for local, remote in ((ml / "models", "models"), (ml / "data" / "esco", "data/esco")):
        api.upload_folder(
            folder_path=str(local), path_in_repo=remote, repo_id=repo, repo_type="model",
            allow_patterns=["*.json", "*.txt", "*.csv", "*.onnx"], ignore_patterns=["**/model.onnx", "*/model.onnx", "__pycache__/*"],
            commit_message=f"Upload {remote}",
        )
    return token


def exists(*args: str) -> bool:
    return subprocess.run(["az", *args, "--only-show-errors"], capture_output=True).returncode == 0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--resource-group", default="recruito-rg")
    parser.add_argument("--location", default="centralindia")
    parser.add_argument("--app", default="recruito-api")
    parser.add_argument("--frontend-url", default="")
    parser.add_argument("--cors-regex", default=r"https://.*\.vercel\.app")
    parser.add_argument("--models-repo", default="", help="Private HF model repo for ML assets (default <hf-user>/recruito-models)")
    args = parser.parse_args()

    if not args.models_repo:
        from huggingface_hub import HfApi
        args.models_repo = f"{HfApi().whoami()['name']}/recruito-models"

    env = dotenv_values(ROOT / "backend" / ".env")
    missing = [v for v in SECRETS.values() if not env.get(v)]
    if missing:
        sys.exit(f"Missing in backend/.env: {', '.join(missing)}")

    sub = json.loads(az("account", "show", "-o", "json"))
    print(f"Subscription: {sub['name']} ({sub['user']['name']})")
    env_name = f"{args.app}-env"

    print("1. Resource group")
    az("group", "create", "-n", args.resource_group, "-l", args.location, "-o", "none")

    print("2. Uploading ML assets to private Hugging Face repo (resumable)…")
    hf_token = upload_ml_assets(args.models_repo)

    print("3. Building image locally (linux/amd64) and pushing to Azure Container Registry…")
    secrets = {**{name: env[var] for name, var in SECRETS.items()}, "hf-token": hf_token}
    env_vars = [f"{var}=secretref:{name}" for name, var in SECRETS.items()] + [
        "HF_TOKEN=secretref:hf-token",
        f"MODELS_REPO={args.models_repo}",
        f"GEMINI_MODEL={env.get('GEMINI_MODEL') or 'gemini-3.5-flash'}",
        "DEBUG=false",
        f"CORS_ORIGIN_REGEX={args.cors_regex}",
    ]
    if args.frontend_url:
        env_vars.append(f"FRONTEND_URL={args.frontend_url.rstrip('/')}")

    # Student subscriptions block ACR Tasks and the Container Apps cloud builder, so the image is
    # built locally (Docker, linux/amd64) and pushed; models are fetched at startup, keeping it small.
    sub_hash = hashlib.sha1(sub["id"].encode()).hexdigest()[:8]
    registry = f"recruito{sub_hash}"
    if not exists("acr", "show", "-n", registry, "-g", args.resource_group):
        az("acr", "create", "-n", registry, "-g", args.resource_group, "--sku", "Basic", "--admin-enabled", "true", "-o", "none")
    image = f"{registry}.azurecr.io/{args.app}:{time.strftime('%Y%m%d%H%M%S')}"
    az("acr", "login", "-n", registry, "-o", "none")
    with tempfile.TemporaryDirectory() as tmp:
        stage(Path(tmp))
        for heavy in ("models/local_qa_model_onnx", "models/sentence_bert_onnx", "data"):
            shutil.rmtree(Path(tmp) / "app" / "ml" / heavy, ignore_errors=True)
        shutil.copy(ROOT / "deploy" / "azure" / "Dockerfile", Path(tmp) / "Dockerfile")
        print(f"  building + pushing {image}")
        result = subprocess.run(["docker", "buildx", "build", "--platform", "linux/amd64", "-t", image, "--push", tmp])
        if result.returncode != 0:
            sys.exit("docker build/push failed (re-run to resume — pushed layers are reused)")

    creds = json.loads(az("acr", "credential", "show", "-n", registry, "-o", "json"))
    if not exists("containerapp", "show", "-n", args.app, "-g", args.resource_group):
        az("containerapp", "env", "create", "-n", env_name, "-g", args.resource_group, "-l", args.location, "-o", "none")
        az("containerapp", "create", "-n", args.app, "-g", args.resource_group, "--environment", env_name,
           "--image", image, "--ingress", "external", "--target-port", "7860",
           "--registry-server", f"{registry}.azurecr.io", "--registry-username", creds["username"],
           "--registry-password", creds["passwords"][0]["value"], "-o", "none", secret=True)
    else:
        az("containerapp", "registry", "set", "-n", args.app, "-g", args.resource_group,
           "--server", f"{registry}.azurecr.io", "--username", creds["username"],
           "--password", creds["passwords"][0]["value"], "-o", "none", secret=True)
        az("containerapp", "ingress", "update", "-n", args.app, "-g", args.resource_group,
           "--target-port", "7860", "--type", "external", "-o", "none")

    print("4. Secrets, environment and scale settings")
    az("containerapp", "secret", "set", "-n", args.app, "-g", args.resource_group,
       "--secrets", *[f"{k}={v}" for k, v in secrets.items()], "-o", "none", secret=True)
    az("containerapp", "update", "-n", args.app, "-g", args.resource_group, "--cpu", "2", "--memory", "4Gi",
       "--min-replicas", "0", "--max-replicas", "1", "--image", image, "--set-env-vars", *env_vars, "-o", "none")

    fqdn = az("containerapp", "show", "-n", args.app, "-g", args.resource_group,
              "--query", "properties.configuration.ingress.fqdn", "-o", "tsv")
    print(f"\nAPI:  https://{fqdn}\nDocs: https://{fqdn}/docs\nFrontend env: NEXT_PUBLIC_API_URL=https://{fqdn}/api/v1")


if __name__ == "__main__":
    main()
