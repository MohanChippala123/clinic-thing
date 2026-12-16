# ClinicForge implementation handoff

Prepared December 15, 2026. Project root: `outputs/clinicforge` inside the task workspace.

## Completed scope

A working first typed fixture slice has been implemented: original adult synthetic case, private authored facts/results/rubric, anonymous session ownership, SQLite versioned initialization, transactional accepted commands with revisions/idempotency, canonical event history, typed patient turns, examination/test requests, explicit unavailable results, diagnosis/plan submission, deterministic evidence-linked evaluation, saved attempts/retry/delete, and generated OpenAPI/TypeScript contracts. The React frontend is implemented, built, and checked in a real browser.

This is Phase 1's first vertical slice, not completion of the full build packet. Phase 2 live inference, Phase 3 voice, Phase 4 optional 3D, and Phase 5 expanded content/comparison/production operations remain incomplete. No clinical human review was performed. All clinical fixtures remain draft. No public deployment occurred.

## Files

- `api/main.py`: HTTP routes, ownership, SQLite commands, canonical events, fixture evaluation.
- `api/models.py`: Pydantic requests and public/evaluation schemas.
- `api/providers.py`: patient/evaluator protocols, deterministic implementations, evidence/score checks.
- `api/content.py`: private original clinical fixture and basic integrity validator.
- `api/migration_001.sql`: initial version marker, sessions, encounters, commands.
- `openapi.json`, `web/src/schema.d.ts`: generated contract artifacts.
- `web/`: React/TypeScript UI, Vite local API proxy, dependency lockfile.
- `tests/test_fixture.py`: meaningful domain and HTTP contract checks.
- `requirements.lock`, `Dockerfile`, `compose.yaml`, `web/Dockerfile`: reproducibility/container configuration.
- `README.md`: local startup and boundaries; `ARCHITECTURE.md`: system design.
- `CONTENT-AUTHORING.md`, `SOURCES.md`, `ASSET-LICENSES.md`: content/provenance guidance.
- `DEMO.md`: a three-minute walkthrough script; no recording was created.

## Commands and observed results

Run from project root, using the task-local environment available during implementation:

```sh
../../work/venv/bin/python -m pytest -q
../../work/venv/bin/python -m api.content
../../work/venv/bin/python -m compileall -q api
```

Observed: **31 tests passed in 3.96 seconds**, content integrity passed with clinical status draft, and backend compilation passed. One upstream Starlette warning reports deprecation of HTTPX use in TestClient. Tests use a temporary SQLite database and deterministic fixture providers; they make no paid-provider calls.

Coverage includes the full fixture HTTP journey and reopening, all encounter ownership routes, public/private separation, duplicate orders/turns/submissions, current-state chat retry, revision conflicts, frozen completed state, unavailable results, stable topic paraphrases and role-change attempts, accepted actions versus verbal claims, exact quote validation, nonexistent/cross-encounter evidence, rubric duplication/invalid verdicts, identity/version/weight/type validation, arithmetic/coverage, request boundaries, deletion cascade, and content mutation rejection (duplicate IDs, absent expected diagnosis, dangling rubric references, nonpositive weights, empty topic terms, and reviewed status without human metadata).

Frontend strict TypeScript checking and Vite production build passed (15 modules). Frozen pnpm lockfile installation passed. A real in-app browser check completed start → typed patient interview → CBC/ferritin request/results → diagnosis/rationale/plan → completed debrief → exact-question evidence jump → saved completed debrief reopening → fresh empty attempt. The evidence link focused the recorded learner turn. Screenshots verified the three-column desktop workstation at 1440px and readable panel navigation at 390px; a DOM width check found no horizontal overflow at 390px. Tab navigation moved focus to the next session control. This is a focused keyboard smoke check, not a full accessibility audit. The upstream development HMR reset the interface once during edits; reopening the saved active attempt restored its transcript. Static bundle private-data scan passed for all authored hidden facts, result strings, and answer-key field names. Container execution was skipped because Docker is unavailable in this environment. Live inference, voice, mic denial/disconnect/interruption, 3D, and worker cleanup checks are skipped because those features are unimplemented. No placeholder checks stand in for them.

## Start and preserve state

Follow README startup commands. Default API is `http://127.0.0.1:8000`; web is `http://127.0.0.1:5173`. SQLite defaults to `data/clinicforge.sqlite3`. Preserve it and the same browser cookie to reopen local attempts. Do not distribute the local SQLite file as sample content; it may contain user-entered training text. No real patient data should be entered.

The implementation environment is under `../../work/venv`; fresh users should create `.venv` in the project and install `requirements.lock`. No secrets were needed or stored. APP_MODE supports fixture only and rejects live mode rather than substituting a demo silently.

## Next executable work

1. Harden server-controlled grading failure persistence/retry and extend content contracts/validation for versioned multi-case authoring before declaring Phase 1 complete against every packet requirement.
2. Implement a real server-side patient adapter and strict evaluator adapter behind existing interfaces. Verify current official provider APIs/model availability and configure server-side credentials through the environment. Keep fixture behavior visibly separate. Add malformed-output/timeout tests and one bounded evaluator repair, then verify an actual successful live call before claiming live support.
3. Add LiveKit voice only after text authority/evidence is reliable: separate worker, short-lived scoped tokens, canonical finalized transcript, interruptions/modality switching, reconnection, cleanup, and explicit typed fallback. LiveKit, STT/TTS, patient and evaluator credentials are not currently required or tested.
4. Add remaining original draft cases and optional room only after the corresponding mechanics pass checks. The user has requested Vercel hosting; deployment preparation and database verification are recorded below. Broader production operations still need the work described in DEPLOYMENT.md.


## Vercel preparation and persistence verification

A Vercel FastAPI entrypoint (`app.py`), same-origin `/api` mount, static build script/configuration, PostgreSQL adapter/migration, exact hosted-origin handling, and secure-cookie behavior are included. `DEPLOYMENT.md` documents the topology and required server-only database environment. Vercel refuses ephemeral SQLite fallback. No live AI or voice support was added as part of hosting.

After these changes, the ordinary suite passed **44 tests**, with **2 opt-in PostgreSQL integration tests skipped** because their separate database variable was not set for that run (13.50 seconds, one upstream TestClient warning). The added checks cover mounted ASGI routing/cookies, local SQLite concurrency, driver transaction/rollback/init contracts, DDL row factories, and transaction-local search-path handling. Fake driver tests are not represented as real database execution.

An isolated real Neon PostgreSQL database was then used through a secret-safe environment wrapper: **2 real integration tests passed in 11.58 seconds**. They exercised persistence/evaluation/deletion and competing same-revision commands across connections. A pooled-connection search-path bug surfaced during the first concurrent run and was corrected by retaining `SET LOCAL search_path` in the application transaction; the contract suite now guards against committing between path selection and application queries. Test-owned sessions/encounters were cleaned up. Credentials are not included in this deliverable.

Production deployment completed December 15, 2026 at https://clinicforge-training.vercel.app (Vercel project clinicforge-training, deployment dpl_G8hgQQoZXQ6A9CoHAvZWJmdFWDJX, READY). A dedicated clinicforge-training-db Neon database uses the existing integration's Free plan. Existing unrelated resources were not changed. Both frontend and API are hosted on Vercel; PostgreSQL is durable Neon storage. Production URL returned HTTP 200 for homepage, /api/health, and /api/ready. A hosted HTTP journey passed create, patient chat, CBC request/result, submit, evidence debrief, exact saved-state reopening, and deletion of its own test attempt. The live case library also rendered in the in-app browser and was left open for the user.

Remote build issues were corrected: requirements.txt contains explicit pins (Vercel rejected an include of requirements.lock), and build.py selects pnpm 11.25.0 explicitly instead of Vercel's older default. The successful remote build and local build both passed. No live model calls or voice services were enabled. Hosting is a functional draft fixture demonstration, not completion of the remaining build phases.
