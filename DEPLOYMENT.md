# Walkable clinic preview

This edition runs locally at http://127.0.0.1:5174 and uses a separate API process on port 8001. See README.md for the startup commands. Its SQLite database lives under this project's own data directory.

The walkable edition is live at https://clinicforge-production.up.railway.app. Railway runs one service with a persistent SQLite volume at /data. The existing Vercel app is a separate edition.

## Railway

Use a dedicated Railway project with one service. The service uses
`railway.toml` and `Dockerfile` to build the game and serve the
frontend and API on one origin. Attach a persistent volume at `/data`
before deploying, then generate a Railway public domain. The service
uses the injected `PORT` and `RAILWAY_PUBLIC_DOMAIN` automatically.
For a custom domain, set `APP_BASE_URL` to its exact HTTPS origin.
The service health check is `/api/ready`.

New hosted accounts and attempts start in an empty database. The
source upload excludes local SQLite data and environment files.

The read-only `/admin` page uses the Railway service variables
`CLINICFORGE_ADMIN_PIN` and `CLINICFORGE_ADMIN_SECRET`. Set the latter
to a strong random value. Rotating either variable invalidates existing
admin sessions. Keep both values server-side. This page does not list
patient conversations, account details, or saved encounters.

## ClinicForge AI interview deployment

The current walkable AI service is `clinicforge-ai` in the
`clinicforge-local-ai` Railway project. It has a dedicated persistent SQLite
volume mounted at `/data`. The older walkable deployment has a separate database.

Set `GROQ_API_KEY` as a server-side service variable when enabling Groq for the
interview. Groq receives synthetic interview questions to identify the case
topics they ask about. The server returns authored case answers and owns the
evidence log and assessment. Keep real patient information out of the simulator.

The default local and keyless deployment uses authored rules. Set
`CLINICFORGE_ENABLE_MODEL_ROUTER=1` only when intentionally testing the bundled
local router. The Railway entrypoint skips that local inference process when
Groq is configured. Compare `/api/capabilities` with `/api/ready` when checking
a release. Readiness confirms the API and database, while capabilities reports
the configured dialogue path.
