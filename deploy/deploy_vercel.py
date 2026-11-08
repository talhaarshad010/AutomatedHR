"""
Deploy the Next.js frontend to Vercel through the REST API (no Vercel CLI needed).

    VERCEL_TOKEN=... backend/.venv/bin/python deploy/deploy_vercel.py --api-url https://<user>-recruito-api.hf.space/api/v1

The token can also live in deploy/.vercel-token (gitignored). Vercel builds the app
remotely; NEXT_PUBLIC_* variables are set on the project before the build.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "frontend"
API = "https://api.vercel.com"
SKIP = {"node_modules", ".next", ".vercel", ".env.local", "tsconfig.tsbuildinfo", ".DS_Store", "next-env.d.ts", "yarn.lock"}


def token() -> str:
    value = os.getenv("VERCEL_TOKEN") or (
        (ROOT / "deploy" / ".vercel-token").read_text().strip() if (ROOT / "deploy" / ".vercel-token").exists() else ""
    )
    if not value:
        sys.exit("Set VERCEL_TOKEN or create deploy/.vercel-token (vercel.com/account/tokens).")
    return value


def files() -> list[Path]:
    out = []
    for path in FRONTEND.rglob("*"):
        rel = path.relative_to(FRONTEND)
        if path.is_file() and not any(part in SKIP for part in rel.parts):
            out.append(path)
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--api-url", required=True, help="Backend base URL ending in /api/v1")
    parser.add_argument("--project", default="recruito")
    args = parser.parse_args()

    env_local = {}
    for line in (FRONTEND / ".env.local").read_text().splitlines():
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            env_local[k.strip()] = v.strip()
    build_env = {
        "NEXT_PUBLIC_SUPABASE_URL": env_local["NEXT_PUBLIC_SUPABASE_URL"],
        "NEXT_PUBLIC_SUPABASE_ANON_KEY": env_local["NEXT_PUBLIC_SUPABASE_ANON_KEY"],
        "NEXT_PUBLIC_API_URL": args.api_url.rstrip("/"),
    }

    # Retries cover brief connection drops (DNS/connect failures) on flaky networks
    client = httpx.Client(base_url=API, headers={"Authorization": f"Bearer {token()}"}, timeout=120,
                          transport=httpx.HTTPTransport(retries=8))
    user = client.get("/v2/user").raise_for_status().json()["user"]
    print("Signed in to Vercel as", user.get("username") or user.get("email"))

    # 1. Project + environment variables
    project = client.get(f"/v9/projects/{args.project}")
    if project.status_code == 404:
        client.post("/v11/projects", json={"name": args.project, "framework": "nextjs"}).raise_for_status()
        print("Created project", args.project)
    else:
        project.raise_for_status()
    client.post(
        f"/v10/projects/{args.project}/env", params={"upsert": "true"},
        json=[{"key": k, "value": v, "type": "plain", "target": ["production", "preview"]} for k, v in build_env.items()],
    ).raise_for_status()
    print("Environment variables set:", ", ".join(build_env))

    # 2. Upload files (content-addressed; unchanged files are skipped by Vercel)
    manifest = []
    paths = files()
    for i, path in enumerate(paths, 1):
        data = path.read_bytes()
        sha = hashlib.sha1(data).hexdigest()
        for attempt in range(6):
            try:
                client.post("/v2/files", content=data, headers={
                    "x-vercel-digest": sha, "Content-Type": "application/octet-stream", "Content-Length": str(len(data)),
                }).raise_for_status()
                break
            except (httpx.TransportError, httpx.HTTPStatusError) as exc:
                if attempt == 5:
                    raise
                print(f"  retrying {path.name}: {exc}")
                time.sleep(5 * (attempt + 1))
        manifest.append({"file": path.relative_to(FRONTEND).as_posix(), "sha": sha, "size": len(data)})
        if i % 25 == 0 or i == len(paths):
            print(f"  uploaded {i}/{len(paths)} files")

    # 3. Production deployment
    deployment = client.post("/v13/deployments", params={"skipAutoDetectionConfirmation": "1"}, json={
        "name": args.project, "project": args.project, "target": "production", "files": manifest,
        "projectSettings": {"framework": "nextjs", "installCommand": "npm install", "buildCommand": "next build"},
    }).raise_for_status().json()
    print("Building", deployment["id"], "…")
    while True:
        time.sleep(10)
        state = client.get(f"/v13/deployments/{deployment['id']}").raise_for_status().json()
        print("  state:", state["readyState"])
        if state["readyState"] in ("READY", "ERROR", "CANCELED"):
            break
    if state["readyState"] != "READY":
        sys.exit(f"Deployment failed — see https://vercel.com/{user.get('username')}/{args.project}")
    aliases = state.get("alias") or [state["url"]]
    print("\nLive at:", " | ".join(f"https://{a}" for a in aliases))


if __name__ == "__main__":
    main()
