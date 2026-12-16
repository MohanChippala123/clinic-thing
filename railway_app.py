"""Serve the bundled frontend and API on a single Railway service."""
import os
from pathlib import Path

from fastapi.staticfiles import StaticFiles

if os.getenv('RAILWAY_ENVIRONMENT_ID') and not (
    os.getenv('DATABASE_URL') or os.getenv('POSTGRES_URL') or Path('/data').is_mount()
):
    raise RuntimeError('Attach a Railway volume at /data before starting ClinicForge.')

from app import PUBLIC, app

app.mount('/assets', StaticFiles(directory=PUBLIC / 'assets'), name='assets')

from api.admin import router as admin_router

app.include_router(admin_router)
