"""Vercel entrypoint: one origin for the Vite client and owner-scoped API.

Vercel serves public/ files through its CDN. Do not mount that directory here.
Local development continues to use Vite's proxy and api.main:app directly.
"""
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

from api.main import app as encounter_api

PUBLIC = Path(__file__).resolve().parent / "public"
app = FastAPI(title="ClinicForge", docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/api", encounter_api)


@app.get("/", include_in_schema=False)
def frontend():
    index = PUBLIC / "index.html"
    if not index.is_file():
        raise HTTPException(503, "Frontend has not been built. Run python build.py.")
    return FileResponse(index, headers={"Cache-Control": "no-cache"})
