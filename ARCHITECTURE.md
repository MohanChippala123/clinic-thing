# Architecture

## Processes and authority

The React/TypeScript/Vite web app renders public case data and commands. FastAPI owns authored case content, anonymous ownership, encounter revisions, accepted actions, the canonical timeline, and evaluation. SQLite persists encounters and idempotency records. The optional future voice worker is not implemented and is not required for the local fixture.

`api/content.py` is private server content. `/cases` exposes public cards and `/cases/{id}/brief` exposes the opening presentation and available action/diagnosis/plan options. Hidden facts, unrequested results, expected diagnosis, and rubric remain private until relevant evidence or completed feedback is returned. The web app does not import server case definitions.

`api/models.py` defines request and response contracts. FastAPI generates OpenAPI; `openapi.json` and generated `web/src/schema.d.ts` expose matching TypeScript types. Mutating request models reject unknown fields. A client cannot supply case facts, evaluations, event IDs, or patient system prompts as authoritative state.

## Persistence and commands

`api/migration_001.sql` creates the version marker, sessions, encounters, owner index, and command table. Encounters store their canonical state and event log as JSON. All accepted events are appended by the application; SQL does not separately enforce immutability of the JSON. SQLite is for one local API instance on a persistent disk. Vercel uses the PostgreSQL adapter in `api/database.py`, with its own schema and migration. A database advisory transaction lock serializes commands across serverless workers; this MVP prioritizes consistent revisions over write throughput. See DEPLOYMENT.md.

Each mutation serializes through a SQLite `BEGIN IMMEDIATE` transaction. Actions check expected revision, IDs, kind, and duplicate orders. Chat turns and submission use idempotency keys. Repeated submissions do not grade again. Events have stable IDs, encounter IDs, sequences, UTC timestamps, actor, payload, and source IDs. `GET /events?afterSequence=N` provides canonical backfill.

The fixture lifecycle is active → submitted → grading → completed, executed synchronously inside submission. There is no durable grading queue yet. Tests immediately record requested and resulted events; an unauthored result produces an explicit unavailable event. No pending-delay state is simulated.

## Patient and feedback

`FixturePatient` matches authored topics and returns only authored responses. It is not a language model and cannot interpret arbitrary paraphrases. A guard keeps common role-change and answer-key requests within the simulation. Unsupported questions remain unknown rather than receiving invented details.

`FixtureEvaluator` reads the canonical encounter after submission. It matches authored rules against disclosed facts and accepted actions, links exact recorded questions where relevant, and leaves communication quality unobservable. A statement that a test was ordered does not count as an actual order. Evaluation validation checks encounter/version identity, rubric completeness, criterion metadata, event ownership/type, exact quote containment, and evidence for positive verdicts. Runtime Pydantic models reject invalid verdicts and unknown fields.

Code computes weighted totals: met = 1, partial = 0.5, missed = 0. Unobservable weights are excluded from the assessable denominator. Coverage is assessable weight divided by total weight. A score is withheld below 80% coverage; the UI must identify it as incomplete. No reviewed source interpretation, clinical accuracy, or real clinical outcome is established by these mechanics.

## Ownership and boundaries

Every encounter route checks session ownership, including transcript/backfill, evaluation, unavailable voice, and deletion. Mutations require the custom header; browser origins are allowlisted. Cookies are HttpOnly and SameSite=Strict, and Secure when the configured app URL uses HTTPS. Opaque encounter IDs do not confer access.

No provider credentials are used in fixture mode. `/capabilities` explicitly reports live inference and voice unavailable. Future providers must run server-side and preserve case authority, canonical evidence, and visible failure handling. See README for current limits and production gaps.

## Hosted entrypoint

Root `app.py` mounts the API under `/api`; root `build.py` prepares Vite files in `public/` for Vercel CDN serving. Hosted execution requires durable PostgreSQL and refuses an ephemeral SQLite fallback. Deployment/production/branch hostnames from the platform form an exact origin allowlist. Driver contract tests, actual database integration tests, mounted ASGI tests, and platform deployment checks are reported separately.
