# ClinicForge Walkable

Play the walkable clinic at https://clinicforge-production.up.railway.app or run this edition locally. The existing hosted edition is at https://clinicforge-training.vercel.app.

An original browser-based clinical training simulator. This first local slice supports a complete typed fictional encounter: interview, authored examinations/tests, working diagnosis and plan, evidence-linked draft feedback, saved attempts, replay, retry, and deletion.

**Simulated training case — not for patient care. Demo mode.** The one adult case is AI-authored and clinically unreviewed. Feedback checks authored simulation rules; it is neither clinical advice nor an accredited or validated assessment. Do not enter real patient information.

## Run locally

Use Python 3.11+, Node.js 22.12+ (Node 24 was used here), and pnpm. From this directory:

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.lock
APP_BASE_URL=http://127.0.0.1:5174 .venv/bin/uvicorn api.main:app --host 127.0.0.1 --port 8001
```

In a second terminal:

```sh
cd web
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://127.0.0.1:5174`. Use that exact host; the default origin allowlist matches it. Vite proxies `/api` to the API on port 8001. The authored interview runs locally without a provider key. Package installation needs network access.

If your Linux Python lacks venv support, install your distribution's Python venv package or create an environment using the official PyPA virtualenv tool. The implementation session used an environment under the task's `work/venv`; this is not part of the deliverable.

## Accounts

Choose **Sign up** in the navigation to register a local username and password. Attempts started while signed in are saved to the account. Guest attempts stay with their browser session. Account data lives in this edition’s SQLite database by default, so a fresh installation has its own accounts.

## Practice flow

Choose **Start Simulation** from the case library. Use **Fullscreen** to expand the clinic view and **Esc** to exit. The circular minimap tracks your location and facing direction, and the visit checklist tracks recorded work. Click or focus the game view. Walk with WASD and look by dragging or using the arrow keys. The on-screen controls also support press-and-hold movement and turning on touchscreens. Follow the corridor signs into the Consultation Suite, Examination Bay, Diagnostics Lab, and Care Planning Office. Approach a monitor and click or tap its screen, or press **E** nearby. The camera focuses on the monitor and the clinical tools open in the terminal view. Use **Patient chart** in the terminal to review the interview and findings. Select **Leave monitor** or press **Esc** to return to walking. The terminals work in fullscreen. A room menu opens the same tools when WebGL is unavailable.

Select the case and read the brief. Ask about symptoms in plain language. The deterministic fixture recognizes authored question topics and returns stable facts; unsupported questions receive an uncertainty response. Request authored investigations, then select a working diagnosis, write a rationale, and choose plan actions. Finish the encounter to see feedback. Evidence links lead to exact recorded questions or accepted actions. Reopen saved attempts in the same browser, retry as a new encounter, or delete an attempt.

The browser receives diagnosis options, but never a marked correct answer, hidden patient facts, unrequested result values, or the rubric during practice. Completed feedback reveals authored criterion outcomes. The rationale is recorded but is not interpreted by the fixture grader. Communication quality is explicitly `not_observable`.

## Configuration

Copy `.env.example` only as a reference. The application does not automatically load `.env`; export environment variables before starting the API, or configure your process runner.

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_MODE` | `fixture` | Only supported mode. `live` fails startup instead of silently substituting a demo. |
| `APP_BASE_URL` | `http://127.0.0.1:5174` | Exact allowed browser origin; HTTPS also enables the secure session-cookie flag. |
| `DATABASE_PATH` | `data/clinicforge.sqlite3` | Local SQLite file path, relative to the API working directory unless absolute. |
| `DATABASE_URL` | unset | Durable server-only PostgreSQL connection URL; required on Vercel. `POSTGRES_URL` is a fallback. |
| `API_PROXY_TARGET` | `http://127.0.0.1:8001` | Vite server-side API target; container web uses `http://api:8000`. |

Session ownership uses server-generated opaque session tokens in an HttpOnly, SameSite=Strict cookie. Clearing the cookie loses access to saved attempts. There is no cross-device login. Mutations require a custom application header and allowed origin; the origin header alone is not used as identity. Local limits include 16 KiB HTTP bodies, 2,000-character utterances/rationales, 30 retained encounters per session, and 300 events per active encounter. Public deployment requires additional operational work, including rate limits, session expiration cleanup, HTTPS topology, and reviewed error handling.

## Verify

From the project directory with the environment activated, or substitute `.venv/bin/python`:

```sh
python -m pytest -q
python -m api.content
python -m compileall -q api
```

Frontend checks and contract regeneration:

```sh
cd web
pnpm build
pnpm generate
```

`openapi.json` is exported from the actual FastAPI application; `src/schema.d.ts` is generated from it. Refresh OpenAPI after changing Pydantic contracts:

```sh
python -c "import json; from api.main import app; open('openapi.json', 'w').write(json.dumps(app.openapi(), indent=2))"
```

Interactive API documentation is at `http://127.0.0.1:8001/docs` while running. See [HANDOFF.md](HANDOFF.md) for the checks actually performed and remaining work.

## Scope and limitations

This implements the first typed fixture vertical slice from the supplied build packet. Evaluator repair/retry jobs, LiveKit voice and worker, speech interruption handling, two additional cases, study mode, comparison views, reviewed clinical sources in feedback, and production hardening are outstanding. The SSE response currently transports a finalized canonical state in one event, rather than streaming generated tokens. Tests are instant by policy; there is no delayed physiology or emergency-room simulation.

Set `GROQ_API_KEY` in the server environment to enable GPT-OSS 120B for interpreting free-form interview questions. ClinicForge sends Groq the current question, fictional scenario facts, and previous topic labels if available, then uses the returned topics to assemble authored replies. Exam results, diagnosis, evaluation, and scoring stay with ClinicForge. Groq free-plan limits are shared across learners, and the interview shows a clear message when the provider rejects a request or the limit is reached. Leave the variable unset for offline authored dialogue. The unavailable voice endpoint returns an actionable 503 and never claims a live connection. No raw audio is captured.

The product category was inspired by Medkit research in the supplied packet. No Medkit source code, prompts, cases, branding, media, or assets were copied. There is no affiliation or endorsement. See [ASSET-LICENSES.md](ASSET-LICENSES.md) and [SOURCES.md](SOURCES.md).

## Vercel hosting

A same-origin FastAPI/Vite deployment configuration and durable PostgreSQL adapter are included. Vercel refuses to use local SQLite. Follow [DEPLOYMENT.md](DEPLOYMENT.md) for setup; [HANDOFF.md](HANDOFF.md) records the actual deployment and verification status. An AI provider key remains optional.
