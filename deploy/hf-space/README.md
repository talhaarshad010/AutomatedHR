---
title: Recruito API
emoji: 🧠
colorFrom: blue
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# Recruito API

FastAPI backend for Recruito: AI resume screening (Sentence-BERT ONNX, spaCy, ESCO, Presidio),
Gemini interview evaluation and post-hiring HR operations. Interactive docs at `/docs`.

Configuration comes from Space secrets (`SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`GEMINI_API_KEY`) and variables (`FRONTEND_URL`, `CORS_ORIGIN_REGEX`).
