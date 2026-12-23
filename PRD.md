# Hi and Hello Super Admin: Product Requirements Document

## Document control

| Field | Value |
|---|---|
| Document | PRD.md at the root of the Voice-AI-Super-Admin repository |
| Product | Super Admin application for the Hi and Hello voice AI platform (API title in backend/app/main.py: Hi & Hello Super Admin API) |
| Version | 1.0 (first issue) |
| Date | 2026-12-18 |
| Status | Draft for review |
| Basis | Source code and git history of branch dev-parna, head commit ea2e77e |
| Prepared by | Claude Code, on the request of the repository owner |
| Owner, reviewer, approver | [TO CONFIRM] |
| Classification | Internal. Contains no secret values and no client names. |
| Format note | This file is Markdown. The INTIME document standard (Times New Roman, justified, navy #0B2756, cyan #25AAE2) applies when it is exported to a Word or PDF document. |

### Method

- Every statement comes from the code, the migrations, the tests, the repository documents or git history. Nothing comes from other projects. A statement that rests on general knowledge of a library, and not on this code, is marked [TO CONFIRM].
- Where the code does not prove a point, the text says [TO CONFIRM]. A known weakness or danger is marked RISK.
- Nothing was run to write this document. No test was executed, no migration was applied, no database or server was touched. No environment with the application dependencies was available on the machine. Where this document says a test should fail or pass, it is a reading of the code, and it says so.
- Whether a migration is applied to any database is not recorded in this repository. This document does not claim it for any database.
- Behaviour of the tenant application (the SaaS product) is outside this repository. Where the Super Admin writes a value that the tenant application must read, this document says the tenant application is expected to read it and marks the enforcement [TO CONFIRM].

### Status words used in this document

| Word | Meaning |
|---|---|
| LIVE | The screen or feature calls the backend and works on real data. |
| MIXED | Part is live and part shows sample or empty data. The text says which. |
| MOCK | The screen shows sample data only. |
| PLACEHOLDER | The screen exists and shows a not available message. |
| [TO CONFIRM] | The code does not prove this. A person must confirm it. |
| RISK | A fault, gap or danger found in the code. |

### Structure

- Part 1: the product, as it is on branch dev-parna. This is the common part.
- Part 2: branch dev-parna. What was done on this branch, commit by commit.
- Part 3: the update rule and the change log.

### Contents

- Part 1, section 1: Purpose, users and scope
- Part 1, section 2: Key concepts
- Part 1, section 3: Architecture, environments and delivery
- Part 1, section 4: Security and cross-cutting design
- Part 1, section 5: Module requirements (5.1 to 5.16)
- Part 1, section 6: Data model and migrations
- Part 1, section 7: Testing
- Part 1, section 8: Open items and risks
- Part 2: Branch dev-parna
- Part 3: Update rule and change log

---

# Part 1. Product

## 1. Purpose, users and scope

### 1.1 Purpose

The Super Admin application is the platform control room for the Hi and Hello voice AI platform. One Super Admin uses it to do the following, as shown by the modules in section 5:

- See and manage tenants: switch a tenant on or off, issue or reset the tenant admin password, set the data retention days (5.3).
- Decide which pages each tenant has and at what level, Edit or View, down to tabs and buttons in Agent Studio (5.9).
- Keep a registry of LLM providers, models and API keys, and decide which providers and models each tenant may use and how many tokens it may hold (5.6, 5.7).
- Do the same for speech to text and text to speech (5.10, 5.11).
- Set the agent and version limits and the Knowledge Base limits of each tenant (5.4, 5.8).
- Keep the carrier credentials for buying phone numbers, set concurrent call limits per carrier and per tenant, and see all phone numbers across tenants (5.12, 5.13, 5.14).
- Work on support tickets raised by tenant admins (5.15).
- Read an append-only, hash-chained audit log of every change the Super Admin makes (4.5, 5.5).
- Keep the Super Admin's own profile and sign-in sessions (5.1, 5.2).

### 1.2 Users

- One Super Admin account. Its email and password come from the server settings SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD. The code has no second user, no role list and no user management (4.3).
- Tenant admins and tenant users are users of the SaaS product. They do not sign in to this application. Their tickets reach this application through shared database tables (5.15).

### 1.3 In scope

- Everything in section 5, as it exists in the code of branch dev-parna.

### 1.4 Out of scope, or not in this repository

- Creating a tenant. The tenants and users tables belong to the SaaS platform. This application reads them and changes only tenants.status and users.password_hash (5.3).
- Running calls, counting tokens, charging or metering. The registry and allocation modules store assignments and ceilings only. Who enforces them at run time is outside this repository (5.6, 5.7, 5.12, 5.13).
- The tenant application code. Where this document says the tenant application reads a value, that is stated by a comment or document in this repository, not proven by code here.
- Revenue, platform call and token KPIs on the dashboard. The code has no data source for them yet (5.16).

### 1.5 Module summary

Route counts are the number of route decorators in each module (116 in total, plus GET /health in app/main.py). Counts of test functions are in section 7.

| Section | Module | Routes | Screen status (5.16) |
|---|---|---|---|
| 5.1 | Sign-in and sessions (auth) | 7 | LIVE (login), Profile MIXED |
| 5.2 | Profile | 2 | MIXED |
| 5.3 | Tenants | 3 | LIVE |
| 5.4 | Agent Config limits | 2 | LIVE |
| 5.5 | Audit Logs | 4 | LIVE |
| 5.6 | LLM registry | 17 | LIVE |
| 5.7 | LLM allocations | 8 | LIVE (4 of the 8 routes have no screen) |
| 5.8 | Knowledge Base settings | 2 | LIVE |
| 5.9 | Modules and access caps | 2 | MIXED |
| 5.10 | STT registry and allocations | 26 | LIVE |
| 5.11 | TTS registry and allocations | 26 | LIVE |
| 5.12 | Telephony carriers | 9 | LIVE |
| 5.13 | Tenant Telephony | 2 | LIVE |
| 5.14 | Phone numbers | 1 | LIVE |
| 5.15 | Support tickets | 5 | LIVE |
| 5.16 | Screens and navigation | 0 | 19 pages: see the table in 5.16 |

## 2. Key concepts

Each line is stated by the code or a document in this repository. The section that proves it is in the last column.

| Term | Meaning in this application | Section |
|---|---|---|
| Tenant | A company on the SaaS platform. Table tenants belongs to the SaaS platform. Status is one of onboarding, active or suspended. | 5.3 |
| Tenant admin | The first users row of a tenant with role admin, oldest first. Passwords are issued for this user. | 5.3 |
| sa_ prefix | Every table this application creates starts with sa_. Tables without the prefix belong to the SaaS platform or are shared, and are read or changed by raw SQL only for the columns named in section 5. | 6.1 |
| Shared database | The Super Admin and the SaaS application use one PostgreSQL database and one Alembic migration chain. | 3.1, 6.2 |
| Platform-wide and per tenant | Carrier credentials, provider registries and models are platform-wide. Allocations, limits, caps, retention and concurrent call pools are per tenant. | 5.6 to 5.13 |
| Registry | The list of providers and models the Super Admin keeps (LLM, STT, TTS). API keys are stored encrypted and are never returned. | 5.6, 5.10, 5.11 |
| Allocation | An assignment of a provider or model to a tenant, with a ceiling. Nothing in this application counts or deducts usage. | 5.7, 5.10, 5.11 |
| Provider step and token pool | A tenant gets a provider first and its models second. The token limit is one total per tenant and provider. All tenants together cannot hold more than the limit set on the provider. | 5.7 |
| Edit and View levels | Edit is the default. View is a cap. The level that applies is the lowest on the chain module, sub-page, tab or action. Only View is stored below the module. | 5.9 |
| Default when no row | Agent Config: 50 agents and 50 versions per agent. Knowledge Base: disabled, 20 MB per file, 10 files. Data retention: 90 days. The tenant application is expected to read no row the same way [TO CONFIRM]. | 5.4, 5.8, 5.3 |
| Audit log | sa_audit_log. Append-only and hash-chained. The database refuses UPDATE, DELETE and TRUNCATE. Changes made through the modules write a row in the same transaction. Sign-in, token refresh, logout, session sign-out and the Profile save write no row (4.6, 5.1, 5.2). | 4.5, 5.5 |
| Refusal row | A row with the action change_refused, written when a data-changing request is answered with a refusal or an error. | 4.6 |

---

## 3. Architecture, environments and delivery

Source of the facts below: files in this repo at branch dev-parna, tip ea2e77e, read on 2026-12-18. Nothing was run.

### 3.1 System context

Facts
- Two code bases in one repo: backend/ (FastAPI, Python) and frontend/ (Next.js, TypeScript). The root also holds docker-compose.yml and .github/workflows/.
- Backend: FastAPI app in backend/app/main.py, title "Hi & Hello Super Admin API", version "1.0.0", docs at /docs and /redoc, health route GET /health (main.py:30) returning {"status": "ok"}. All routers sit under the prefix /api (main.py:27).
- Backend middleware: CORSMiddleware (origins from FRONTEND_ORIGINS, credentials allowed, methods GET POST PUT PATCH DELETE OPTIONS, headers Authorization and Content-Type) and AuditContextMiddleware (request id, IP, browser; logs refused or failed changes).
- Backend routers (backend/app/api/router.py, 17 include_router calls): auth at /auth; tenants, tenant_modules, kb_settings, tenant_config, tenant_telephony all at /tenants; llm_registry at /llm; stt at /stt; tts at /tts; llm_allocations, stt_allocations, tts_allocations with no prefix; telephony at /telephony; phone_numbers at /phone-numbers; support at /support; audit at /audit-logs; profile at /profile.
- Backend database access: SQLAlchemy 2.0 engine from DATABASE_URL with pool_pre_ping (app/core/database.py). Schema is managed by Alembic only (comment at main.py:9). The code uses SQLAlchemy models for sa_ tables and raw SQL text() for tables it does not own.
- Frontend: Next.js 16.4.6, React 19.3.0, TypeScript, Tailwind 3. Listens on 3001 (package.json scripts dev and start). "/" redirects to "/login" (next.config.ts). Page components in frontend/app/pages: agent-config, ai-service-console, audit-logs, dashboard, founder-client-portfolio, founder-overview, founder-product-strategy, founder-revenue, founder-risks, founder-unit-economics, manage-tenants, modules, phone-numbers, profile, settings, support-tickets, telephony, tenant-telephony, tokens. The frontend reads NEXT_PUBLIC_API_URL (fallback http://localhost:8008) and calls the backend from the browser.
- Database: one PostgreSQL, shared with the SaaS app. Proof: deploy.yml migrate step comment ("This database is shared with the SaaS app and its alembic chain"); docs/db-grants.sql line 4 ("The SaaS application keeps its own user"); one Alembic chain holds both the SaaS tables and the sa_ tables (section 6.2). There is no database service in docker-compose.yml.
- Owned by this repo (proven by prefix and model): the 26 sa_ tables listed in 6.1.
- Owned by the SaaS app or tenant app, per statements in code or docs: phone_numbers (tenant_telephony/service.py docstring and tests/conftest.py comment); support_tickets, support_ticket_comments, support_ticket_attachments, support_ticket_events are shared with the tenant admin app (docs/support-tickets-contract.md); tenants, users, pages, sub_pages, user_page_access, auth_identities are listed as "SaaS tables" in docs/db-grants.sql section 4.
- Tables created by the shared Alembic chain with no statement of owner: listed in 6.1 as [TO CONFIRM].
- External services referenced in config: Mailtrap (email), Firebase (admin password sync), AWS S3 (support ticket attachments). Carrier names (Twilio, Vobiz, AVOXI, Telnyx) are seed rows in sa_telephony_providers.

Rules
- The running API must not alter tables (db-grants.sql header: the app user cannot create, alter or drop a table).
- Every new table the app uses needs one more GRANT line (db-grants.sql section 5).

Open items
- [TO CONFIRM] Whether the SaaS app and this app share one database server in every environment. Code and docs say "shared", but no file names the host. Files: .github/workflows/deploy.yml (migrate step comment), backend/docs/db-grants.sql:4.
- [TO CONFIRM] Which team owns each non-sa_ table that has no statement. See 6.1.

### 3.2 Environments and ports

Facts
- Two environments exist in the deploy workflow: main and dev. Same docker-compose.yml for both; values differ through a root .env written by the deploy job.
- Compose project name: sa_super_admin on main, dev_sa_super_admin on dev (written as COMPOSE_PROJECT_NAME).
- Table of names and ports (deploy.yml env block, docker-compose.yml):

| Item | main | dev |
|---|---|---|
| NAME_PREFIX | empty | dev_ |
| Backend container | sa_backend | dev_sa_backend |
| Frontend container | sa_frontend | dev_sa_frontend |
| Backend image | sa_backend_image | dev_sa_backend_image |
| Frontend image | sa_frontend_image | dev_sa_frontend_image |
| Host port, API (127.0.0.1) | 8010 | 8012 |
| Host port, web (127.0.0.1) | 8011 | 8013 |
| Container port, API | 8008 | 8008 |
| Container port, web | 3001 | 3001 |

- Ports bind to 127.0.0.1 only. nginx and certbot are set up by hand on each VPS and are not in this repo (docker-compose.yml header, deploy.yml header).
- Volumes: backend mounts the file ./backend/.env at /app/.env read only. Frontend uses the named volume sa_profile_photo at /app/public/sa-profile (keeps the uploaded profile photo across deploys; filled from the image on first start).
- Health checks in compose: backend runs python urllib GET http://127.0.0.1:8008/health; frontend runs node fetch http://127.0.0.1:3001/login and passes if response ok. Both: interval 30s, timeout 10s, retries 3; start_period 20s (backend) and 40s (frontend). Restart policy unless-stopped on both.
- Backend image: python:3.12-slim-bookworm, runs as user and group id 10001, CMD uvicorn on 0.0.0.0:8008. Frontend image: node:22-bookworm-slim, runs as user node, npm ci, npm run build, npm run start.
- NEXT_PUBLIC_API_URL is a build argument, baked into the browser bundle. Compose refuses to build if it is unset.
- Env file handling by name: the root .env (names NAME_PREFIX, COMPOSE_PROJECT_NAME, BACKEND_PORT, FRONTEND_PORT, NEXT_PUBLIC_API_URL; chmod 600) is generated on the VPS from the deploy job. backend/.env is generated on the VPS from the secret BACKEND_ENV_FILE (chmod 640, group 10001). The app reads /app/.env itself and lets the file win over container variables (compose comment; config.py _load_env_file).
- Repo hygiene: .gitignore ignores files starting with .env except .env.example and backend/.env.example. Only backend/.env.example is tracked. backend/.dockerignore keeps .env files out of the image.
- Local run: backend/start.ps1 starts uvicorn with --reload on port 8008 using backend/.venv. Frontend dev port 3001.

Rules
- Deploy folder on the VPS is emptied before each extract (deploy.yml "Prepare release on VPS"). Anything stored there outside Docker volumes is lost.
- Main and dev must not share both host and folder (deploy.yml validate step).

Open items
- [TO CONFIRM] Whether main and dev run on one VPS or two. The workflow supports both; the secrets are not readable here.
- [TO CONFIRM] Whether nginx and TLS exist for each environment. Not in this repo.
- RISK: the /health route does not test the database (deploy.yml health check comment), so a deploy can pass with a broken database connection.

### 3.3 CI/CD

Facts
- Files: .github/workflows/ci-cd.yml (name "CI / CD - Super Admin"), deploy.yml (reusable, workflow_call only), rollback.yml (manual). All three are new on dev-parna against main.
- Triggers of ci-cd.yml: push to main or dev; workflow_dispatch with boolean input run_migrations (default false). A push to dev-parna triggers nothing. Commit 1280751 (2026-12-03, "ci: deploy dev from the dev branch instead of dev-parna") replaced dev-parna with dev in the push list and in the deploy condition. Result: work on dev-parna is not checked by CI until it reaches dev or main.
- Job ci (ubuntu-latest, timeout 45 minutes). Steps in order: checkout (fetch-depth 0); Gitleaks scan (image zricethezav/gitleaks:v8.30.1) of the pushed commits; Node 22 setup; npm ci; npm run lint with continue-on-error true (ci-cd.yml:72); npm test (node --test); npm run build with a placeholder API URL; Python 3.12 setup; pip install -r backend/requirements-dev.txt; check that alembic heads shows exactly one "(head)"; backend tests with 14 --deselect flags.
- Job deploy: needs ci; runs only when the branch is main or dev; calls deploy.yml with environment main or dev, ref github.sha and run_migrations true only for a manual run with the box ticked.
- deploy.yml: one job, concurrency group sa-deploy-<environment>, no cancel, timeout 30 minutes. Secret names read, plain on main and with the DEV_ prefix on dev, no fallback between them: VPS_HOST, VPS_PORT, VPS_USER, VPS_SSH_KEY, VPS_APP_DIR, BACKEND_ENV_FILE, NEXT_PUBLIC_API_URL, MIGRATION_DATABASE_URL. The job has no environment: key, so no GitHub Environment is used in the file.
- deploy.yml steps: validate secrets and values; checkout at ref; git archive; SSH setup; scp archive (3 tries); prepare release on VPS (empty folder, extract, write root .env); write backend/.env from the secret; docker compose build --pull; migrate (only if run_migrations is true: alembic current, alembic upgrade head, alembic current, using MIGRATION_DATABASE_URL in a temporary migrate.env); docker compose up -d --force-recreate --remove-orphans and image prune; health check (curl backend /health and frontend /login on 127.0.0.1, 30 tries 3 s apart, plus container status Up); on failure show compose logs; always remove the SSH key.
- rollback.yml: manual only; inputs environment (dev or main) and ref; calls deploy.yml with run_migrations false. It runs no CI and no migration.
- Deselected tests (commit c810ec1, 2026-12-02, message: 13 failing tests plus the test_check_file_refuses_a_bad_file cases; "370 passed, 21 deselected, 0 failed" on a clean export at that date). The workflow has 14 --deselect flags (ci-cd.yml:126-139):

| Test id | Exists in today's file |
|---|---|
| test_llm_token_pool.py::test_the_repo_has_one_alembic_head_after_the_merge | yes |
| test_audit_api.py::test_meta_lists_every_action_with_a_label_and_an_area | yes |
| test_audit_coverage.py::test_every_route_that_changes_data_is_in_the_manifest_and_nothing_extra_is | yes |
| test_audit_log_protection.py::test_the_category_function_matches_the_app_for_every_action | yes |
| test_stt_schema_and_routes.py::test_the_audit_check_knows_every_stt_action_and_matches_the_model | yes |
| test_tts_schema_and_routes.py::test_the_audit_check_knows_every_tts_action_and_matches_the_model | yes |
| test_support_tickets.py::test_list_returns_every_tenants_tickets_and_filters_by_tenant | yes |
| test_support_tickets.py (7 other ids: test_the_id_pads_to_four_digits_and_grows_past_9999, test_a_key_copied_to_another_ticket_cannot_be_read, test_a_chat_message_moved_to_another_ticket_or_position_is_unreadable, test_support_chat_is_saved_encrypted_and_audited_without_the_text, test_two_messages_get_two_seq_numbers, test_a_file_whose_key_cannot_be_read_is_listed_without_a_link, test_check_file_refuses_a_bad_file) | no, name not found by grep "def <name>" |

- Finding: only 1 of the 8 support ticket ids still exists in backend/tests/test_support_tickets.py. The file changed after c810ec1 (commits 7a0db49 on 2026-12-03 and later).
- Stale text: the ci-cd.yml comment at line 118 says the head test "expects head r1d7f3a9c850, the head is now s2e8b4d6f071". The head computed from the migration files is q5e9a7c3b246 (6.2).

Rules
- A migration on a server runs only by hand: start ci-cd.yml manually and tick run_migrations, after the SaaS team agrees and a backup exists (deploy.yml migrate step comment, ci-cd.yml input text).
- A rollback does not touch the database.

Open items
- RISK: backend tests run in CI with 14 tests removed. The audit manifest test and the head test are among them (ci-cd.yml:126-129).
- RISK: 7 deselect ids match no test, so they remove nothing (my understanding of pytest: an id that matches nothing is ignored without error) [TO CONFIRM].
- RISK: lint failures do not block the build (ci-cd.yml:72). The comment counts 45 errors as of 2026-12-02.
- RISK: the "single head" step counts lines containing "(head)". Behaviour with the duplicate revision ids is [TO CONFIRM] (6.2).
- [TO CONFIRM] Whether CI is green today. No run was seen or made.
- [TO CONFIRM] Whether GitHub repository settings add approvals for deploys. The workflow file has none.

### 3.4 Configuration

Facts
- Settings live in backend/app/core/config.py (91 lines). The loader reads backend/.env and overwrites existing environment variables with the file values. Settings is a frozen dataclass read at import time.
- Required at startup: validate_settings() raises RuntimeError if any of SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD, JWT_SECRET_KEY, DATABASE_URL is empty (config.py:83).
- DATABASE_URL: legacy DATABASE_PATH is the fallback; postgres:// and postgresql:// are rewritten to postgresql+psycopg://.
- Names, purpose and defaults (no values shown):

| Name | Purpose | Default in code | In .env.example |
|---|---|---|---|
| DATABASE_URL | PostgreSQL URL | empty | yes |
| SUPERADMIN_EMAIL | Super Admin login email (also read by migration q9c4e6a8b732 to seed sa_profile) | empty | yes |
| SUPERADMIN_PASSWORD | Super Admin password | empty | yes |
| JWT_SECRET_KEY | Token signing secret | empty | yes |
| ACCESS_TOKEN_EXPIRE_MINUTES | Access token life | 10 | yes |
| REFRESH_TOKEN_IDLE_MINUTES | Refresh token idle life | 15 | yes |
| FRONTEND_ORIGINS | Allowed CORS origins, comma separated | http://localhost:3001 | yes |
| COOKIE_SECURE | Secure flag on cookies | false | yes |
| TRUST_PROXY_HEADERS | Take client IP from X-Forwarded-For for the audit log | false | no |
| LLM_KEY_ENCRYPTION_KEY | Locks LLM provider keys (base64 of 32 bytes) | empty | yes |
| TELEPHONY_ENCRYPTION_KEY | Locks carrier credentials; tenant app needs the same value | empty | yes |
| PII_ENCRYPTION_MASTER_KEY | Master for per tenant keys; locks support ticket chat and file keys | empty | no |
| AWS_ACCESS_KEY_ID | S3 access for ticket attachments | empty | no |
| AWS_SECRET_ACCESS_KEY | S3 access for ticket attachments | empty | no |
| AWS_S3_BUCKET | Attachment bucket | empty | no |
| AWS_REGION | S3 region | us-east-1 | no |
| MAILTRAP_HOST | Mail API host | empty | yes |
| MAILTRAP_API_TOKEN | Mail API token | empty | yes |
| MAILTRAP_FROM_EMAIL | Sender address | empty | yes |
| MAILTRAP_FROM_NAME | Sender name | Hi and Hello | yes |
| MAILTRAP_INBOX_ID | Sandbox inbox id | empty | yes |
| FIREBASE_CREDENTIALS_JSON | Service account JSON, inline | empty | yes |
| FIREBASE_CREDENTIALS_FILE | Service account file path | empty | yes |
| FIREBASE_PROJECT_ID | Firebase project | empty | yes |
| APP_VERSION | Version stored on audit rows, cut to 32 characters (app/core/audit.py:30) | 1.0.0 | no |
| NEXT_PUBLIC_API_URL | Frontend build time API base URL | http://localhost:8008 in frontend code | not applicable |

- Missing from backend/.env.example while read by code: TRUST_PROXY_HEADERS (config.py:53), PII_ENCRYPTION_MASTER_KEY (config.py:61), AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET, AWS_REGION (config.py:63-66), APP_VERSION (audit.py:30). That is 7 names.
- Secrets in the deploy workflow are named in 3.3. Their values were not read.

Rules
- Secret values never go in the database or in git (config.py comments; .env.example header).
- The LLM key and the telephony key must differ (.env.example comment; tests use different test keys).

Open items
- RISK: a new environment built from .env.example alone lacks the 7 names above. Support ticket attachments and chat need the AWS and PII names (config.py comments). Whether the code fails or skips when they are empty is [TO CONFIRM].
- [TO CONFIRM] Which of these names are set on the real servers. Real env files were not read.

## 4. Security and cross-cutting design

Scope of this section: code in backend/app/core, backend/app/main.py, backend/app/api/router.py, the auth and audit modules, and backend/docs/db-grants.sql. Read from code only. Nothing was run. No migration is claimed as applied in any database.

### 4.1 Application entry and middleware

- File: app/main.py. FastAPI app titled "Hi & Hello Super Admin API", version 1.0.0. Interactive docs are always on at /docs and /redoc (no condition in code).
- Schema is not created at startup. A comment says Alembic manages the schema and `alembic upgrade head` must run before the API starts. There is no startup hook, shutdown hook or background task in the files in scope.
- All routers mount under the prefix /api (app/main.py include_router(api_router, prefix="/api")). app/api/router.py adds a second prefix per module. In scope: /auth, /tenants (tenants and tenant_config share it), /audit-logs, /profile.
- One route lives in main.py: GET /health, no guard, returns {"status": "ok"}. It does not touch the database.
- CORS: origins from FRONTEND_ORIGINS; credentials allowed; methods GET, POST, PUT, PATCH, DELETE, OPTIONS; request headers allowed: Authorization and Content-Type only. No expose_headers is set.
- Middleware: AuditContextMiddleware (see 4.6). It is added after CORS, so it is the outer layer.
- validate_settings() is not called at startup. It runs only when a token is created (app/core/security.py) and at sign-in (app/modules/auth/service.py).

### 4.2 Settings

Settings are read from environment variables at import time. The file backend/.env is loaded first and its values overwrite the shell variables (code comment: project-local settings must win over a stale shell variable). A change needs a restart. Names and defaults only. Values are never printed here.

| Setting | Environment name | Default in code | Used for |
|---|---|---|---|
| superadmin_email | SUPERADMIN_EMAIL | empty | The one Super Admin sign-in email |
| superadmin_password | SUPERADMIN_PASSWORD | empty | The one Super Admin sign-in password (compared as plain text) |
| jwt_secret_key | JWT_SECRET_KEY | empty | HMAC key that signs access tokens |
| access_token_expire_minutes | ACCESS_TOKEN_EXPIRE_MINUTES | 10 | Access token life |
| refresh_token_idle_minutes | REFRESH_TOKEN_IDLE_MINUTES | 15 | Refresh token idle life and cookie max age |
| database_url | DATABASE_URL, or legacy DATABASE_PATH | empty | PostgreSQL URL, rewritten to the postgresql+psycopg scheme |
| frontend_origins | FRONTEND_ORIGINS (comma list) | http://localhost:3001 | CORS origins |
| cookie_secure | COOKIE_SECURE | false | Secure flag of the refresh cookie |
| trust_proxy_headers | TRUST_PROXY_HEADERS | false | Read client IP from X-Forwarded-For |
| llm_key_encryption_key | LLM_KEY_ENCRYPTION_KEY | empty | Master key for LLM provider API keys |
| telephony_encryption_key | TELEPHONY_ENCRYPTION_KEY | empty | Master key for telephony carrier credentials |
| pii_encryption_master_key | PII_ENCRYPTION_MASTER_KEY | empty | Master key for per-tenant personal data |
| aws_access_key_id, aws_secret_access_key, aws_s3_bucket | AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET | empty | Private S3 bucket |
| aws_region | AWS_REGION | us-east-1 | S3 region |
| mailtrap_host, mailtrap_api_token, mailtrap_from_email, mailtrap_inbox_id | MAILTRAP_HOST, MAILTRAP_API_TOKEN, MAILTRAP_FROM_EMAIL, MAILTRAP_INBOX_ID | empty | Email sender |
| mailtrap_from_name | MAILTRAP_FROM_NAME | Hi and Hello | Sender display name |
| firebase_credentials_json, firebase_credentials_file, firebase_project_id | FIREBASE_CREDENTIALS_JSON, FIREBASE_CREDENTIALS_FILE, FIREBASE_PROJECT_ID | empty | Firebase password sync |
| (not in Settings) | APP_VERSION | 1.0.0 | Written to each audit row, cut at 32 characters (read in app/core/audit.py with os.getenv) |

Rules:
1. validate_settings() raises RuntimeError when SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD, JWT_SECRET_KEY or DATABASE_URL is empty.
2. validate_settings() does not check the encryption keys, Mailtrap, AWS or Firebase settings. Each of those is checked when first used.
3. With no DATABASE_URL the engine is None and get_session() raises RuntimeError("DATABASE_URL is not set in backend/.env").
4. The database session has autoflush off and expire_on_commit off. get_db() yields a session and closes it. It does not commit or roll back. Services commit.

### 4.3 Sign-in, sessions and tokens

Facts about the model (app/core/security.py, app/core/deps.py, app/modules/auth):

- One Super Admin account. Its email and password come from SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD. Both are compared in constant time with hmac.compare_digest. The password in the environment is plain text, not a hash.
- The access token is a custom signed token, not a library JWT. Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256 of the payload with JWT_SECRET_KEY). Payload fields: sub (email), type "access", iat, exp, and sid (session id) when issued from a session.
- Access token life is ACCESS_TOKEN_EXPIRE_MINUTES (default 10). The signature is compared in constant time. Verification needs type "access" and exp in the future. Any failure gives 401 "Invalid or expired access token".
- The refresh token is secrets.token_urlsafe(64). Only its SHA-256 hex digest is stored, in sa_auth_sessions.refresh_token_hash. The plain token lives only in the cookie.
- Refresh cookie: name hi_hello_refresh_token, httponly, samesite lax, path /api/auth, secure from COOKIE_SECURE, max age REFRESH_TOKEN_IDLE_MINUTES times 60 (default 15 minutes).
- Refresh rotates the token on every call, under a row lock (SELECT ... FOR UPDATE), so two concurrent refreshes cannot reuse one token. Each refresh sets a new expiry of now plus the idle minutes. This is a sliding idle expiry.
- The guard require_super_admin (app/core/deps.py) reads the Authorization header, needs the "Bearer " prefix, decodes the token and returns the sub claim. Missing or wrong header gives 401 "Authentication required". Every in-scope route except login, refresh, logout, me and health uses it.
- Sign-in, refresh and sign-out write no audit row, by decision recorded in app/core/audit_context.py and tests/test_audit_coverage.py ("decided with the Super Admin").

Known limits of the token model (each is a fact from the code):

- require_super_admin does not read sa_auth_sessions and does not check the sid claim. After logout or "sign out other devices", the refresh token stops working at once, but an access token already issued stays valid until it expires (up to ACCESS_TOKEN_EXPIRE_MINUTES).
- require_super_admin does not compare the sub claim with SUPERADMIN_EMAIL. Any validly signed access token passes. Only this application signs tokens. [TO CONFIRM] whether this is intended.
- decode_access_token does not call validate_settings. With an empty JWT_SECRET_KEY, verification would use an empty key. Token creation is blocked by validate_settings in that case. RISK.
- No rate limit, lockout or failed-sign-in log exists in the auth code. RISK.
- No absolute session limit and no purge of old sa_auth_sessions rows exist in the code. [TO CONFIRM] whether intended.

### 4.4 Encryption keys

File: app/core/crypto.py. Cipher: AES-256-GCM. Master keys are base64 of exactly 32 bytes. A fresh random 12-byte nonce is drawn for each encryption. The associated data (aad) is bound into the tag, so a ciphertext copied to another row fails to decrypt. Empty plaintext is refused. Every failure raises CryptoError, whose message never holds secret material. The module states: no key versioning, and losing a master key means the stored secrets must be entered again.

| Key | Environment name | Protects | Functions | Rule |
|---|---|---|---|---|
| LLM key | LLM_KEY_ENCRYPTION_KEY | LLM provider API keys in sa_llm_providers | encrypt_secret, decrypt_secret | Strict base64, 32 bytes |
| Telephony key | TELEPHONY_ENCRYPTION_KEY | Telephony carrier credentials in sa_telephony_providers | encrypt_telephony_secret, decrypt_telephony_secret | Separate from the LLM key on purpose. The tenant app needs the same value to read them (config comment). A ciphertext made with one key does not open with the other |
| PII master key | PII_ENCRYPTION_MASTER_KEY | Personal data per tenant (the config comment names support ticket chat and file keys) | encrypt_for_tenant, decrypt_for_tenant | Standard or URL-safe base64, 32 bytes. A tenant key is derived with HKDF-SHA256, info "hi-hello:pii:" plus the tenant id, 32 bytes. The Hi and Hello app must derive it the same way (code comment) |

Notes:
- generate_master_key() returns a new base64 key of 32 random bytes.
- The three keys are checked only when an encrypt or decrypt call runs. A missing key is not caught at startup.
- This section does not describe which tables use the PII key today. See the support section.

### 4.5 Audit log design

Files: app/core/audit.py (writer), app/modules/tenants/models.py (AuditLog model and action lists), alembic/versions/p8b3d5f7a621_sa_audit_log_iso.py (chain, triggers, verify function), app/modules/audit (read side, see 5.5). The model docstring cites ISO/IEC 27002:2022 control 8.15 (logging) and states the table "Never holds a password or an API key".

Table sa_audit_log:

| Column | Type | Set by |
|---|---|---|
| id | String(36), primary key | app (uuid4) |
| actor_email | String(320), not null | app |
| action | String(32), not null | app. CHECK ck_sa_audit_log_action limits it to a fixed list |
| tenant_id | String(36), null | app. Text, no foreign key. Empty for platform events |
| entity_type, entity_id | String(32), String(36), null | app |
| old_value, new_value | String(64), null | app (cut at 64) |
| created_at | BigInteger, not null | app sends epoch seconds, trigger overwrites |
| snapshot | JSONB, null | app (page states after a module save) |
| seq | BigInteger, not null, unique index uq_sa_audit_log_seq | trigger, gap-free |
| occurred_at | timestamptz, not null | trigger (clock_timestamp) |
| prev_hash, row_hash | String(64), null | trigger |
| category | String(24), null | app, or trigger when empty |
| outcome | String(10), not null, default success | app. CHECK in success, refused, failure |
| reason | String(200), null | app (cut at 200) |
| actor_id, actor_role | String(64), String(32), null | app from request context |
| actor_type | String(10), not null, default user | app. CHECK in user, system |
| source_ip | INET, null | app from request context |
| user_agent | String(256), null | app |
| request_id | UUID, null | app |
| details | JSONB, null | app (cleaned) |
| app_version | String(32), null | app |
| is_legacy | Boolean, not null, default false | rows written before migration p8b3d5f7a621 |

Other indexes: idx_sa_audit_log_tenant_id, idx_sa_audit_log_created_at, idx_sa_audit_log_entity (entity_type, entity_id), idx_sa_audit_log_request_id, idx_sa_audit_log_category.

Rules:
1. write_audit() queues one row on the caller's session and does not commit. The row is added to the session just before commit. A rollback drops the queued rows. The insert is the last step of the transaction so the chain lock is held briefly (code comment: avoids a deadlock between two saves).
2. If the session has no transaction, write_audit() begins one so that a rollback event fires.
3. The actor_type written by the app is always "user". Value "system" is allowed by the database but no code path in scope writes it.
4. The database trigger sa_audit_log_chain (BEFORE INSERT) takes the advisory lock 727010, sets seq to the last seq plus one, sets occurred_at from the database clock, sets created_at, fills category with sa_audit_category() when empty, and sets prev_hash and row_hash.
5. row_hash is the SHA-256 (hex) of a JSON array that holds the previous hash, seq, UTC time text, actor fields, action, category, outcome, reason, tenant_id, entity fields, old and new value, details, snapshot, source IP, request id, user agent, app version and is_legacy. The time is written in UTC, so the hash does not depend on the session time zone.
6. The triggers sa_audit_log_no_update_delete and sa_audit_log_no_truncate refuse UPDATE, DELETE and TRUNCATE with an insufficient_privilege error, for every user including the owner.
7. The migration states that a table owner can still switch triggers off or drop the table. This is why the chain exists. The function sa_audit_verify(from, to) walks the chain and names the first bad row with one of three reasons: a row is missing, the link to the previous row is broken, the row was changed after it was written.
8. Secret guard on details (app/core/audit.py clean_details). A key is replaced by "[removed]" when its name contains password, passwd, secret, api_key, apikey, authorization, credential, private_key, encrypted, nonce or bearer; when it equals token, key or hash; or when it ends with _token. Limits: text cut at 300 characters, 50 items per list or object, depth 5, and a total of 8000 bytes (above that, details become {"truncated": true, "keys": [...]}). Call sites still decide what goes in.
9. Category rules exist twice: category_for() in Python and sa_audit_category() in SQL. Tests compare them for every action. Order of the Python rules: tenant (password_generated, password_regenerated, status_changed, password_emailed, password_email_failed, data_retention_changed); access (page_enabled, page_disabled, access_level_changed, or a name ending _access_denied); tokens (ending _palloc_limit, _palloc_unit or _balance_updated); allocation (containing _palloc_ or _alloc_); key (containing _key_, _cred_ or _credit_); model (_model_); provider (_provider_ or _version_); audit (change_refused, audit_exported); otherwise other.
10. The action list in the model has 121 names (tenant 7, LLM 27, STT 33, TTS 33, audit 2, knowledge base 3, support 4, agent config 1, access 1, data retention 1, telephony 9). Each name must be 32 characters or fewer. Each needs a label in app/modules/audit/registry.py. Tests enforce both.
11. Adding an action needs a migration that updates the CHECK list. Later migrations read the live constraint, add the new names and keep the old ones. Their downgrades restore the old list as NOT VALID so old audit rows stay.

Audit actions written by the modules in this PRD slice (exact names): password_generated, password_regenerated, password_emailed, password_email_failed, status_changed, data_retention_changed, agent_alloc_limits, audit_exported, change_refused. Auth and profile write none.

### 4.6 Request context middleware and refusal logging

File: app/core/audit_context.py. Class AuditContextMiddleware, a pure ASGI middleware, applies to HTTP requests only.

Context captured per request:
1. request_id: the X-Request-ID request header when it is a valid UUID, otherwise a new UUID. The value is returned in the X-Request-ID response header.
2. source_ip: the socket client address. When TRUST_PROXY_HEADERS is true, the first value of X-Forwarded-For instead. Must parse as an IP address, else null.
3. user_agent: first 256 characters.
4. actor: the sub claim of a valid bearer token. No token or a bad token gives no actor. The middleware never raises for this. actor_id is the email cut at 64 characters. actor_role is set to the fixed text "super_admin" whenever there is an actor.
5. write_audit() reads this context. Code outside a request (a script, a direct service call) gets an empty context.

Refusal logging. The middleware writes one row, action change_refused, after the response, when all of these hold:
1. LOG_REFUSALS is true (module flag, true in production code; tests turn it off by default).
2. The method is POST, PUT, PATCH or DELETE.
3. An actor exists (valid bearer token).
4. The path does not start with /api/auth/.
5. The status is 400, 403, 404, 409 or 422, or 500 and above. Status 401, 405 and other 4xx are not logged.

The row is written on its own database session (dependency overrides honoured), because the request transaction was rolled back. outcome is "refused", or "failure" for 500 and above. reason is a one-line text: "Server error" for 500 and above; the detail text cut at 200 characters for a text detail; field names only for a validation error. details hold method, route, status and path ids. tenant_id comes from a tenant_id path parameter when it is a UUID. A failure to write the row is logged with logger.exception and never changes the answer the user got.

Category of a refusal row (route text rules, in order): route ends with /modules gives access; contains -limits gives tokens; contains allocations, -models, /tenants/bulk or -providers gives allocation; contains credential gives key; contains /models gives model; contains /providers or /versions gives provider; starts with /api/tenants/{tenant_id} gives tenant; anything else gives audit.

Not logged by design (code comment): sign-in, refresh and sign-out, and requests with no valid bearer token.

### 4.7 Email sender

File: app/core/email.py. Sends through the Mailtrap Email API with the standard library only.
1. Needs MAILTRAP_HOST, MAILTRAP_API_TOKEN and MAILTRAP_FROM_EMAIL. A host that starts with "sandbox." also needs MAILTRAP_INBOX_ID. A full https URL in the host setting is accepted.
2. Each recipient must contain "@". The request is a POST of JSON with a bearer token and a timeout of 10 seconds.
3. A failure raises EmailError. HTTP errors log the status code and the first 300 characters of Mailtrap's reply. The module never logs the email body (bodies can hold secrets).
4. In this slice the only caller is the tenant password email (see 5.3), category "admin-password".

### 4.8 Firebase password sync

File: app/core/firebase_sync.py. Purpose (module docstring): set a user's password in Firebase Authentication without knowing the old one, so a Super Admin reset also reaches Firebase.
1. is_configured() is true when FIREBASE_CREDENTIALS_JSON or FIREBASE_CREDENTIALS_FILE is not empty. Otherwise the caller skips the sync.
2. set_password(uid, new_password) calls the Firebase Admin SDK update_user. One Firebase app named "super-admin-password-sync" is made per process, under a lock. FIREBASE_PROJECT_ID is used when set. HTTP timeout is 10 seconds (the SDK default of 120 seconds is avoided on purpose).
3. Errors become FirebaseSyncError with the class name and the first 200 characters of the reason. Invalid JSON in the credential is reported without echoing it. The firebase-admin package is imported only when used.
4. The password and the credential are never logged.

### 4.9 S3 helper

File: app/core/s3.py. A private S3 bucket helper for support ticket attachments. It is out of scope for the modules in this PRD slice. Facts only: keys come from AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY and AWS_S3_BUCKET; uploads ask for AES256 server-side encryption; download links are presigned GET links valid for 900 seconds; the client uses signature v4, 3 retries, connect timeout 5 seconds and read timeout 30 seconds; the helper logs no key, link or file name.

### 4.10 Database roles and grants

Source: docs/db-grants.sql. The file says the DBA runs it as the table owner and the application never runs it. It describes two kinds of database user.
- Owner (today postgres): runs migrations and can change structure. Its URL is not put in the running server's .env. For a server migration, the command runs with DATABASE_URL set to the owner URL for that one command.
- App user sa_app: the running API uses it as DATABASE_URL. It works with rows only and cannot create, alter or drop a table. The file says that in development the existing postgres URL stays in DATABASE_URL and sa_app is used on every server.

Grants listed in the file, relevant to this slice:

| Object | Grant to sa_app | Note in file |
|---|---|---|
| sa_auth_sessions, sa_tenant_agent_config, sa_tenant_data_retention and other sa_ tables | SELECT, INSERT, UPDATE, DELETE | Tables the application owns |
| sa_audit_log | SELECT, INSERT | Add and read only. Triggers also refuse UPDATE, DELETE, TRUNCATE |
| sa_profile | SELECT, UPDATE | Read, and Edit Details updates it |
| pages, sub_pages, tenants, users | SELECT | SaaS tables |
| auth_identities | SELECT | Password reset: is the tenant admin linked to Firebase. Select only |
| tenants | UPDATE on columns status and updated_at | Switch a tenant on or off |
| users | UPDATE on columns password_hash and updated_at | Generate or reset a tenant admin's password |
| user_page_access | SELECT, INSERT, DELETE; UPDATE on column level | Enable Modules (not in this slice) |

Further facts from the file:
- The tenant app's own database user needs SELECT on sa_tenant_agent_config and sa_tenant_data_retention to apply the limits and retention days (comments in the file). No row means defaults, read the same way by the tenant app.
- Every new table the application uses needs one more GRANT line on every server. A missing grant shows as "permission denied for table X" on the screen.

Open items for 4:
- RISK: access tokens outlive logout and sign-out until expiry (app/core/deps.py, app/core/security.py).
- RISK: no rate limit or lockout on POST /api/auth/login (app/modules/auth/router.py, service.py).
- RISK: decode_access_token does not call validate_settings (app/core/security.py).
- RISK: the interactive docs /docs and /redoc are always on (app/main.py).
- [TO CONFIRM] whether require_super_admin should compare sub with SUPERADMIN_EMAIL (app/core/deps.py).
- [TO CONFIRM] whether validate_settings should run at startup (app/main.py).
- [TO CONFIRM] whether a maximum session length and a purge of old sa_auth_sessions rows are wanted.
- [TO CONFIRM] whether the browser frontend sends or reads X-Request-ID, since CORS allows only Authorization and Content-Type and exposes no headers (app/main.py).
- RISK: sa_profile has only SELECT and UPDATE for sa_app in docs/db-grants.sql, while the first profile save inserts a row (see 5.2).

---

## 5. Module requirements (modules in this slice)

### 5.1 Sign-in and sessions (auth)

#### Purpose
Sign the Super Admin in with one account from the environment. Keep refresh-token sessions in sa_auth_sessions. Show the signed-in devices and let the Super Admin sign other devices out. The device-name helper turns a browser string into text such as "Chrome on Windows".

#### Status
Built: login, refresh with rotation, logout, current user, sessions list, sign out one device, sign out all other devices. Tested: no test calls these routes with real behaviour. Only one test posts an empty body to login to prove sign-in is not audit-logged (tests/test_audit_requests.py).

#### API routes
Full path includes the /api prefix and the /auth prefix.

| Method | Path | Who may call | What it does |
|---|---|---|---|
| POST | /api/auth/login | Anyone | Body: email, password (1 to 256 characters), remember_me (default true). Checks the environment account. Sets the refresh cookie. Returns access_token, token_type "bearer", expires_in (seconds) and user {email, role "super_admin"}. Wrong login gives 401 "Invalid email or password" |
| POST | /api/auth/refresh | Anyone with the refresh cookie | Rotates the refresh token, sets the new cookie, returns a new access token and user. No cookie gives 401 "Refresh session not found". Unknown, revoked or expired session gives 401 "Refresh session expired" |
| POST | /api/auth/logout | Anyone | Revokes the session of the cookie when present, deletes the cookie, returns 204. Always 204 |
| GET | /api/auth/me | Valid bearer token (checked inside the route, not through require_super_admin) | Returns {email, role "super_admin"} from the token. 401 when missing or bad |
| GET | /api/auth/sessions | Super Admin (require_super_admin) | Returns devices (up to 20 sessions still signed in, most recently used first), sessions (the 10 newest sign-ins of any state) and hidden_active (count of signed-in sessions with no recorded device) |
| DELETE | /api/auth/sessions/{session_id} | Super Admin | Signs out one session. 204 on success. 400 "This is the session you are using. Use Log out instead." for the caller's own session. 404 "That session is not active" |
| POST | /api/auth/sessions/sign-out-others | Super Admin | Revokes every other active session of the account and returns the sessions list with signed_out set to the count |

#### Data
Table sa_auth_sessions (model app/modules/auth/models.py; created by migration b5e2a8c1d647, device columns added by s3f9b5d7c041).

| Column | Type | Constraint |
|---|---|---|
| id | String(36) | Primary key (uuid4 text) |
| user_email | String(320) | Not null. Index idx_sa_auth_sessions_email |
| refresh_token_hash | String(64) | Not null, unique (uq_sa_auth_sessions_refresh_token_hash). Index idx_sa_auth_sessions_token_hash. SHA-256 hex of the refresh token |
| created_at, last_activity_at, expires_at | BigInteger | Not null. Epoch seconds |
| revoked_at | BigInteger | Null until signed out |
| user_agent | String(300) | Null. Rows made before the device migration stay null |
| ip_address | String(45) | Null |

No foreign keys. The plain refresh token is never stored. Email matching in queries ignores case.

#### Business rules
1. Login compares the lower-cased email with SUPERADMIN_EMAIL and the password with SUPERADMIN_PASSWORD, both in constant time, and gives one generic error for either mistake.
2. The login email is trimmed and lower-cased. It must contain "@" and must not start or end with "@".
3. Login runs validate_settings() first. A missing required setting raises RuntimeError.
4. A successful login stores a session with expiry of now plus REFRESH_TOKEN_IDLE_MINUTES (default 15 minutes) and the browser string (cut at 300) and IP address (cut at 45) from the request context.
5. The access token carries the session id in the sid claim and lives ACCESS_TOKEN_EXPIRE_MINUTES (default 10).
6. Refresh fails when the session is revoked or its expiry is not in the future. On success it replaces the token hash, sets last_activity_at to now and moves the expiry to now plus the idle minutes.
7. Refresh fills user_agent or ip_address only when the session has none. A known value is never overwritten.
8. The refresh response returns the email from SUPERADMIN_EMAIL, not the email stored on the session.
9. The remember_me field is accepted and ignored. The cookie life is always the idle minutes.
10. A session shows status signed_out when revoked_at is set, expired when expires_at is not in the future, current when its id equals the sid of the caller's token, else active. Only active sessions have can_sign_out true. A token issued before the sid feature has no sid, so no session is shown as current.
11. Only sessions with a recorded user_agent appear in the lists. Sessions without one are counted in hidden_active and are still ended by sign-out-others.
12. is_mobile is true when the device name ends with iPhone, iPad or Android. Device name uses the browser first (Edge, Opera, Firefox, Chrome, Safari) and the system (iPhone, iPad, Android, Windows, Mac, ChromeOS, Linux). An unknown browser string gives its first product word (cut at 30) or "Unknown device".
13. Sign out of one or all other sessions revokes refresh tokens only. See the token limits in 4.3.

#### Audit actions written
None. The middleware skips every path under /api/auth/, so refusals on these routes are not logged either.

#### Settings used
SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD, JWT_SECRET_KEY, ACCESS_TOKEN_EXPIRE_MINUTES, REFRESH_TOKEN_IDLE_MINUTES, COOKIE_SECURE, TRUST_PROXY_HEADERS (changes the stored IP), DATABASE_URL.

#### Tests
- No file tests login, refresh, logout, me, sessions or device parsing. A search of backend/tests for sa_auth_sessions, auth/sessions, device_name, authenticate, create_access_token and hash_token found nothing.
- tests/test_audit_coverage.py lists login, refresh and logout as exempt from audit, with a stated reason.
- tests/test_audit_requests.py (20 test functions, see 5.5) has one case: an empty-body POST to /api/auth/login answers 422 and writes no audit row.

#### Open items
- RISK: the auth module has no direct tests (backend/tests).
- RISK: sign-out does not end issued access tokens (app/core/deps.py).
- RISK: no rate limit or lockout (app/modules/auth/router.py).
- RISK: the sessions routes DELETE /api/auth/sessions/{session_id} and POST /api/auth/sessions/sign-out-others are not in the MANIFEST of tests/test_audit_coverage.py. By reading the code, the manifest test (line 99) and the exempt-routes test (line 119) should fail for them. Not run.
- [TO CONFIRM] remember_me is unused (app/modules/auth/schemas.py line 7). Remove it or implement it.
- [TO CONFIRM] no absolute session limit and no purge of old sessions.
- [TO CONFIRM] whether sign-out of other devices should be audit-logged, since the path rule hides it.

### 5.2 Profile

#### Purpose
Show and edit the Super Admin's own profile. Docstring: one row per Super Admin, email is the key and matches the sign-in email. The "Member Since" text on the screen reads account_created_on (model comment).

#### Status
Built and tested: read the profile, first save creates the row, later saves update name and phone. Not built: change of email, role or organisation through the API (fixed by design in the schema docstring). No audit row is written for a profile save.

#### API routes

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/profile | Super Admin (require_super_admin) | Returns the row for the signed-in email. With no row it returns 200 with empty name and phone, role "Super Admin", organisation "InTime", organisation id "INT", account_created_on null, and writes nothing (it logs a warning) |
| PATCH | /api/profile | Super Admin | Body: full_name (2 to 100 characters), phone_number (5 to 30 characters, only digits and + ( ) - . and space). Both are trimmed. Updates name and phone. With no row, it creates the row. Returns the profile |

The email always comes from the token, never from the body.

#### Data
Table sa_profile (model app/modules/profile/models.py; migration q9c4e6a8b732, create date 2026-12-01).

| Column | Type | Constraint |
|---|---|---|
| email | String(320) | Primary key |
| full_name | String(100) | Not null |
| phone_number | String(30) | Not null |
| role | String(50) | Not null |
| org_name | String(100) | Not null |
| org_id | String(30) | Not null |
| account_created_on | Date | Not null |

No foreign keys. The migration inserts one row for SUPERADMIN_EMAIL only when that variable is set where the migration runs. The inserted values are full name "Super Admin", phone "+91 98765 43210", role "Super Admin", organisation "InTime", organisation id "INT", account_created_on today. The migration docstring marks the phone as [TO CONFIRM] (a sample number from the screen).

#### Business rules
1. The row is found by comparing lower-cased email with the lower-cased login email.
2. GET never writes.
3. The first PATCH with no row stores the typed name and phone, the default role "Super Admin", organisation "InTime", organisation id "INT", and today's date, with the email stored lower-case.
4. If two first saves arrive together, the second one catches the IntegrityError, rolls back, reloads the row and updates it.
5. A PATCH on an existing row changes only full_name and phone_number.
6. A bad body is refused with 422 and creates nothing.
7. A request with no token gets 401.

#### Audit actions written
None. A refused PATCH is logged by the middleware as change_refused under category audit (route rule fallback).

#### Settings used
None directly. The migration reads SUPERADMIN_EMAIL.

#### Tests
tests/test_profile.py, 8 test functions: GET with no row is 200, empty and writes nothing; GET with a row; first save creates the row; second save updates the same row; save changes only name and phone of an existing row; email matched ignoring case and stored lower-case; bad save refused and creates nothing; no token gives 401.

#### Open items
- RISK: docs/db-grants.sql grants sa_app only SELECT and UPDATE on sa_profile. The first save does an INSERT (app/modules/profile/router.py lines 58 to 69). The database may refuse it. Not proven, no database was touched.
- RISK: PATCH /api/profile is not in the MANIFEST of tests/test_audit_coverage.py. By reading the code, the manifest test (line 99) should fail for it. Not run.
- [TO CONFIRM] whether profile changes must be audit-logged.
- [TO CONFIRM] the sample phone number "+91 98765 43210" in migration q9c4e6a8b732 is a placeholder.
- [TO CONFIRM] migration q9c4e6a8b732 builds its INSERT as an SQL string from the environment value with only single quotes removed.

### 5.3 Tenants (status, admin password, data retention)

#### Purpose
Module docstring: tenants as the Super Admin sees them. The tables tenants and users belong to the SaaS platform. This module reads them and changes only data (tenants.status and users.password_hash). It never changes their structure. Its own history is in sa_audit_log. The module also holds the AuditLog model and the action lists used by the whole application.

#### Status
Built: list tenants, read one tenant, one save request that can change status, issue or reset the tenant admin's password, and set data retention days. After a password is issued the code syncs Firebase and emails the password. Tested: data retention and Firebase sync paths. Not covered by a dedicated test file: the tenants router as a whole.

#### API routes

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/tenants | Super Admin | Returns all tenants, newest created_at first (nulls last), then by name. Each item: id, name, status, gstin, admin_name, admin_email, has_password, created_at, retention_days, retention_saved |
| GET | /api/tenants/{tenant_id} | Super Admin | Returns one tenant. 404 "Tenant not found" |
| PATCH | /api/tenants/{tenant_id} | Super Admin | Body: status (onboarding, active or suspended, optional), issue_password (default false), retention_days (optional). Saves all staged changes in one transaction. Returns {tenant, password}. The reply carries Cache-Control no-store and Pragma no-cache because it can hold the plain password once |

There is no route to create, rename or delete a tenant in this module.

#### Data
Tables owned by the SaaS platform, used by raw SQL only (no model in this repo). Their structure and constraints are not defined here. [TO CONFIRM].
- tenants: columns read id, name, status, gstin, created_at. Written: status, updated_at.
- users: columns read id, name, email, password_hash, tenant_id, role, created_at. Written: password_hash, updated_at. The tenant admin is the user with role "admin" and the oldest created_at.
- auth_identities: columns read provider, provider_subject, user_id (Firebase link).

Table sa_tenant_data_retention (model app/modules/tenants/retention.py; migrations i9d5f1a3e702 and j0e6a2b4c813):

| Column | Type | Constraint |
|---|---|---|
| tenant_id | UUID | Primary key. Foreign key to tenants.id, ON DELETE RESTRICT (in the migration, not in the model) |
| retention_days | Integer | Not null, default 90. CHECK ck_sa_tenant_data_retention_days_allowed: the value is 1, or between 30 and 180 and a multiple of 30 |
| created_at, updated_at | timestamptz | Not null, default now() |

Table sa_audit_log: see 4.5. Docstring of the retention model: no row means the default 90 days; this module only stores the number; the tenant app reads it and does the deleting.

#### Business rules
1. A tenant status is one of onboarding, active, suspended (schema Literal). The words used in the error texts are "On verification" (onboarding), "Active" and "Inactive" or "switched off" (the code does not map them in one place). [TO CONFIRM] the screen words.
2. A PATCH with no status, no issue_password and no retention_days gives 400 "There is nothing to save".
3. A PATCH runs in one transaction. The tenant row is locked first. An unknown tenant gives 404 "Tenant not found". Any error rolls everything back.
4. Retention is allowed only when the status after this save is active. Otherwise 409 "Data retention can only be changed while the tenant is Active". A request that sets active and a new retention together is allowed. A request that sets suspended with a retention is refused whole.
5. retention_days must be a strict whole number, one of 1, 30, 60, 90, 120, 150, 180. Other values give a validation error.
6. The first retention save creates the row even at 90 days and counts as a change from "not set". An unchanged repeat writes nothing.
7. Issuing a password needs an admin user. None gives 409 "This tenant has no admin user yet".
8. A first password (the admin has no password hash) is allowed only while the stored status is onboarding. Otherwise 409 "A first password can only be generated while the tenant is On verification". The rule uses the status stored before the save, so "generate password" and "set Active" can be saved together for an onboarding tenant.
9. When the admin already has a hash, the same request is a reset. The code states no status rule for a reset.
10. A generated password has 12 characters with at least one lower-case letter, one upper-case letter, one digit and one symbol. The characters l, 1, I, O and 0 are left out. Symbols come from a fixed set of 13 characters defined in app/modules/tenants/passwords.py. It is drawn with the secrets module.
11. The password is stored as scrypt: scrypt$16384$8$1$salt$hash (N 16384, r 8, p 1, 16-byte random salt, 32-byte output, base64). The format matches the SaaS platform. Length must be 8 to 128.
12. A status write happens only when the new status differs from the stored one.
13. After the commit, and only when a password was issued, the code runs two best-effort steps. A failure in either never undoes the save.
    - Firebase sync: outcome "skipped" when no credential is set; "not_linked" when no Firebase identity exists for the admin; "failed" when the link lookup or the Firebase call fails; "synced" on success. A failed lookup rolls the session back.
    - Email: sends the password to the admin through the email sender (4.7). Subject "Your account is approved" for a first password or "Your password has been reset" for a reset. The body holds organisation, login email and the plain password. Success sets email_sent true and writes password_emailed; failure writes password_email_failed.
14. The plain password is returned once in the PATCH reply (password, admin_email, action, email_sent) and is never logged or written to the audit log. A test asserts this.
15. The Firebase outcome is stored in details.firebase_sync of the email audit row.

#### Audit actions written
- password_generated: details first_password, tenant_status.
- password_regenerated: same details.
- status_changed: old and new status labels; details {status: {old, new}}.
- data_retention_changed: old "n days" or "not set", new "n days"; details retention_days old and new, default_days 90.
- password_emailed and password_email_failed: details password_action and firebase_sync.
All five are filed under category tenant.

#### Settings used
MAILTRAP_HOST, MAILTRAP_API_TOKEN, MAILTRAP_FROM_EMAIL, MAILTRAP_FROM_NAME, MAILTRAP_INBOX_ID, FIREBASE_CREDENTIALS_JSON, FIREBASE_CREDENTIALS_FILE, FIREBASE_PROJECT_ID, DATABASE_URL.

#### Tests
No file is named for the tenants router. Coverage comes from:

| File | Test functions | Covers |
|---|---|---|
| tests/test_tenant_data_retention.py | 24 | Table rules (default 90, 1 or 30 to 180 step 30, one row per tenant, foreign key blocks tenant delete); PATCH with retention_days; 401 and 404; refused when not Active and the save is refused whole; atomic save; one audit row per change and none on repeat; category tenant; migration up and down |
| tests/test_firebase_password_sync.py | 11 | Reset reaches Firebase when linked; unlinked admin skipped; first password does not call Firebase; Firebase failure, missing credential and lookup failure do not undo the reset; password never logged or audited; firebase_sync module unit cases (credential check, bad JSON not echoed, SDK errors wrapped) |
| tests/test_audit_coverage.py | 5 | The manifest names the six tenant actions for PATCH /api/tenants/{tenant_id} |

#### Open items
- [TO CONFIRM] No dedicated test found for: GET list and detail shape, a status-only PATCH, the password email text, the Mailtrap send, the 409 rules for first password and missing admin.
- [TO CONFIRM] The code allows a status change between any two statuses. No transition rule is written.
- [TO CONFIRM] A password reset has no status rule (app/modules/tenants/service.py, _issue_password).
- RISK: the plain password is sent by email and returned in the reply (by design in code comments). It depends on Mailtrap and on the Cache-Control headers.
- RISK: sa_app needs SELECT on auth_identities. Without it the Firebase lookup fails and the outcome is "failed" (comment in app/modules/tenants/service.py).
- [TO CONFIRM] RETENTION_STEP (30) is defined and never used (app/modules/tenants/retention.py line 15).
- [TO CONFIRM] Two migration files are identical copies with the original revision id: alembic/versions/i9d5f1a3e702_sa_tenant_data_retention copy.py and alembic/versions/h8c4e0f2d691_calls_recording_storage copy.py.
- [TO CONFIRM] 1 day is allowed "for now" per the code comment (app/modules/tenants/retention.py line 16).

### 5.4 Agent Config limits (tenant_config)

#### Purpose
Model docstring: the Agent Config limits of one tenant (Studio Controls, Agent Config). One row per tenant. No row means the default limits. The tenant app reads the table to stop an admin from creating more agents, or more versions of one agent, than the Super Admin allowed.

#### Status
Built and tested: read limits, save limits, audit, migration rules. Whether the tenant app enforces the limits is outside this repo. [TO CONFIRM].

#### API routes

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/tenants/{tenant_id}/agent-config | Super Admin | Returns tenant_id, tenant_status, configured (false when no row), max_agents, max_versions_per_agent and limits (min, max, default, presets for agents and versions). 404 "Tenant not found" |
| PUT | /api/tenants/{tenant_id}/agent-config | Super Admin | Body: max_agents and max_versions_per_agent. Saves both in one transaction and returns the same shape as GET |

#### Data
Table sa_tenant_agent_config (model app/modules/tenant_config/models.py; migrations t5b1d7f9a263 and g7b3d9e1c580).

| Column | Type | Constraint |
|---|---|---|
| tenant_id | UUID | Primary key. Foreign key to tenants.id, ON DELETE RESTRICT (migration) |
| max_agents | Integer | Not null, default 50. CHECK between 1 and 100 |
| max_versions_per_agent | Integer | Not null, default 50. CHECK between 1 and 100 |
| created_at, updated_at | timestamptz | Not null, default now() |

Migration t5b1d7f9a263 created the table with defaults 10 and 5 and a versions range of 1 to 50. Migration g7b3d9e1c580 widened versions to 1 to 100 and set both defaults to 50. It does not change saved rows. Its downgrade fails while any row has more than 50 versions.

#### Business rules
1. Limits: agents 1 to 100, default 50, presets 5, 10, 25, 50, 100. Versions per agent 1 to 100, default 50, presets 3, 5, 10, 20, 50, 100. The screen reads these from the GET reply.
2. The save body forbids extra fields and needs whole numbers (strict). A decimal, a text number or a boolean gives 422. A value outside the range gives 422.
3. A save locks the tenant row first, so two saves for one tenant run one after the other.
4. A suspended tenant gives 409 "This tenant is switched off. Switch it on to change its agent limits". Reading is still allowed. An onboarding tenant is not blocked by this code.
5. A tenant with no row reads the defaults 50 and 50 with configured false.
6. The first save creates the row, even when the values equal the defaults. Later saves update the same row and set updated_at.
7. One audit row is written only when the saved values differ from the values before (the defaults count as "before" when there is no row). A repeat save, or saving the defaults for a new tenant, writes none.
8. Any error rolls the transaction back, so the row and its audit row are written together or not at all.

#### Audit actions written
agent_alloc_limits. Old and new labels read "N agents, M versions". Details hold each field old and new. entity_type is agent_config and entity_id is the tenant id. Category is allocation (the name contains _alloc_), shown on the Audit Logs screen as "Agent Config".

#### Settings used
None directly (DATABASE_URL for the session).

#### Tests
tests/test_tenant_config.py, 20 test functions: row defaults; database refuses values outside the rules; edge values; one row per tenant and foreign key; a tenant with a row cannot be deleted; no row reads defaults; 404; 401; create then update the same row; tenants are separate; out-of-range gives 422 and writes nothing; suspended tenant gives 409; one audit row per change and none on repeat; defaults for a new tenant log nothing; audit screen category; downgrade keeps audit rows; the migration adds the actions the model lists; 100 allowed and 101 refused; the limits downgrade restores the old rule and refuses while a row is above 50.

#### Open items
- [TO CONFIRM] Enforcement of these limits by the tenant app (outside this repo). The grants file says the tenant app needs SELECT on sa_tenant_agent_config.
- [TO CONFIRM] An onboarding tenant can be saved (only suspended is refused), app/modules/tenant_config/service.py.
- RISK: a refused PUT is filed by the middleware under category tenant, while a successful save is filed under allocation (app/core/audit_context.py, route rule order).

### 5.5 Audit Logs (read side, export, verify)

#### Purpose
Module docstring: reading the audit log: a filtered, paged list, an export, and the check of the chain. Nothing here writes except the export's own row. The registry gives each action a plain-language label so the screen, the export and the tests agree. Table design and the writer are in 4.5 and 4.6.

#### Status
Built and tested: list, filters, paging, meta, CSV and JSON export, chain verify, labels. No route changes or deletes audit rows. The audit module has no model of its own: the model is in app/modules/tenants/models.py.

#### API routes
All four routes use require_super_admin. Prefix: /api/audit-logs.

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/audit-logs/meta | Super Admin | Returns categories, outcomes and every action with its label and category, for the screen filters |
| GET | /api/audit-logs | Super Admin | Returns a page of rows, newest first. Query: filters below, limit (default 50, 1 to 200), before_seq (1 or more). Reply: items, has_more, next_before_seq |
| GET | /api/audit-logs/export | Super Admin | Returns a CSV or JSON file of the filtered rows, oldest first. Query: filters, format (csv or json, default csv), limit (default 5000, 1 to 10000). Writes one audit row for the export |
| GET | /api/audit-logs/verify | Super Admin | Query: from_seq (default 1), to_seq (optional). Runs the chain check and returns ok, checked, head_seq, head_hash, first_bad_seq, reason, verified_at |

Filters (max lengths): tenant_id 36, category 24, action 32, actor 320, outcome 10, entity_type 32, entity_id 36, request_id 36, date_from 40, date_to 40, q 100.

#### Data
Reads sa_audit_log (see 4.5). It also reads, by raw SQL, tenants (name), and the tables sa_llm, sa_stt and sa_tts providers and models, sa_tenant_llm, sa_tenant_stt and sa_tenant_tts allocations and provider allocations, to show names. Table names come from a fixed pattern on entity_type, never from the request. It calls the database function sa_audit_verify().

#### Business rules
1. Paging is by seq: rows with seq below before_seq, newest first. has_more is true when one more row exists. next_before_seq is the seq of the last item when has_more is true.
2. tenant_id and request_id must be UUIDs, else 422 "<name> is not a valid id". date_from and date_to must be ISO dates or date-times, read as UTC when no zone is given, else 422. A date alone as date_to means the whole day (the end is the start of the next day, exclusive).
3. category, action, outcome, entity_type and entity_id match exactly. actor matches as a case-insensitive "contains". q matches case-insensitively in actor_email, action, reason, old_value, new_value, entity_id, details (as text) and the tenant name. The characters %, _ and backslash in a filter are treated as plain text.
4. Each row has a summary sentence: actor plus the label of the action, with the tenant name or "a tenant". The target name is added in brackets when known. A deleted record falls back to details.target. Rows for the actions ending _palloc_limit, _palloc_unit, _balance_updated, and for kb_alloc_limits, agent_alloc_limits, data_retention_changed, telephony_alloc_changed, ticket_status_changed, ticket_priority_changed and status_changed read "from X to Y". A change_refused row reads "<who> tried <METHOD route>, and it was refused" (or "failed") plus the reason.
5. An old row written the old way is listed with a sentence and is_legacy true.
6. Export returns the newest N rows (N is limit) in oldest-first order. CSV is UTF-8 with a byte order mark and has 19 columns: seq, occurred_at, actor_email, actor_role, action, category, outcome, tenant_id, tenant_name, entity_type, entity_id, old_value, new_value, reason, source_ip, request_id, summary, details, row_hash.
7. A CSV cell that starts with =, +, -, @, tab or carriage return gets a leading single quote, so a spreadsheet does not run it as a formula.
8. JSON export holds exported_at, count, head_seq, head_hash and rows. Both formats return headers X-Audit-Head-Seq, X-Audit-Head-Hash, X-Audit-Row-Count, Content-Disposition (file name audit-log-YYYYMMDD-HHMMSS plus the format) and Cache-Control no-store. A format other than csv or json gives 422 "format must be csv or json".
9. The export writes one audit row audit_exported with details format, count, the filters used and head_seq, and commits. This is a GET that changes data.
10. Verify returns the database result. A changed or removed row is named by first_bad_seq with a reason.
11. Categories shown to the screen: tenant, access, allocation, tokens, provider, model, key, audit (labels: Tenant; Modules and access; Agent Config; Tokens and credits; Settings: providers; Settings: models; Settings: API keys; Audit). Outcomes: success "Done", refused "Refused", failure "Failed".

#### Audit actions written
audit_exported (by this module). change_refused is written by the middleware (4.6).

#### Settings used
None directly. TRUST_PROXY_HEADERS and APP_VERSION affect the rows the writer stores.

#### Tests

| File | Test functions | Covers |
|---|---|---|
| tests/test_audit_api.py | 27 | List newest first with a sentence per row; provider names and deleted-provider fallback; field-by-field update details; no key in any field; filters (tenant, category, action, outcome, actor, text, date in UTC, request id and record); bad filter gives 422; paging; empty log; meta; verify passes and names a changed row; CSV and JSON export, export is logged, export follows filters, limit keeps newest rows, formula quoting, bad format; every route needs the Super Admin; no route changes the log; old-style row; refused-request summary |
| tests/test_audit_coverage.py | 5 (one is parametrized over every action) | Manifest of every POST, PUT, PATCH and DELETE route with its audit actions or an exemption reason; actions are real, labelled and written in code; every action fits the 32-character column |
| tests/test_audit_log_protection.py | 22 | Database only: old-style insert still works; trigger sets seq, time, hash; UPDATE, DELETE, TRUNCATE refused, also for a user with only INSERT and SELECT; verify names changed or removed rows; parallel writers keep one chain; rollback leaves no gap; SQL category function equals the app function for every action; legacy rows kept and chained; downgrade removes only the two new actions; indexes and constraints exist |
| tests/test_audit_requests.py | 20 | Request id, browser and actor on a row; IP from the proxy header only when trusted; refused and failed requests logged with a reason; validation errors show field names only; 500 shows "Server error"; reads and unsigned requests write nothing; a log failure does not change the answer; the switch turns refused rows off; rows added at commit and dropped on rollback; two sessions do not wait on each other; details cleaning and size cut; diff_fields |
| tests/test_crypto.py | 9 | AES-GCM helper: round trip, no plaintext in ciphertext, new nonce each time, ciphertext cannot move to another row, tamper detected, wrong key, bad key, key length, empty secret |

#### Open items
- [TO CONFIRM] Category "other" is used by support ticket actions (comment in app/modules/tenants/models.py) but is not listed in CATEGORIES in app/modules/audit/registry.py. The /meta filter list has no "other".
- [TO CONFIRM] The export is a GET with a write side effect. Decide whether it should be a POST (app/modules/audit/router.py).
- RISK: the manifest test in tests/test_audit_coverage.py has no entry for PATCH /api/profile, DELETE /api/auth/sessions/{session_id} and POST /api/auth/sessions/sign-out-others. By reading the code it should fail. Not run.
- RISK: the app user can add rows but a table owner can still disable the triggers. Only the hash chain and verify detect that (migration p8b3d5f7a621 docstring).
- [TO CONFIRM] Which database role runs verify and whether sa_app may execute sa_audit_verify. The grants file does not mention the function.
- [TO CONFIRM] No retention or archive rule for sa_audit_log exists in the code.

### 5.6 LLM registry (providers, keys, models, setup flow)

#### Purpose

The Super Admin manages LLM providers, one encrypted API key per provider, and the model catalogue. Source docstring (app/modules/llm_registry/service.py, lines 1 to 8): "LLM providers, their API keys, and the model catalogue, as the Super Admin manages them." A provider holds one key. Each model holds its own API URL. A provider can have models at several URLs.

#### Status

Built in code: 17 routes, one-request setup flow with a live model-list check per URL, key encryption, key and credit status, soft switches (on, off, deprecated), hard delete of a provider with confirmation, one access rule (access.py). Tests exist for all of these (nothing was run for this document). Not built or not proven: no rule reads credit_available_status; can_use_model has no caller in app code; whether the tenant app applies the access rule is [TO CONFIRM].

#### API routes

All paths start with /api/llm. Every route is guarded by require_super_admin (bearer token, app/core/deps.py). Source: app/modules/llm_registry/router.py. The credential, setup and validate routes send Cache-Control: no-store and Pragma: no-cache.

| Method | Path | Who may call | What it does |
|---|---|---|---|
| POST | /api/llm/providers/setup | Super Admin | Saves a provider, its key and its models together in one transaction. Each new or changed model code is checked against the model list of its own URL. Reply: saved, detail, provider, models, saved_model_codes, rejected. Never returns the key. (line 36) |
| GET | /api/llm/providers | Super Admin | Lists providers, ordered by sort_order then provider_code. (line 47) |
| POST | /api/llm/providers | Super Admin | Creates a provider. Status 201. Created off, no key. (line 52) |
| GET | /api/llm/providers/{provider_id} | Super Admin | Returns one provider. (line 57) |
| PATCH | /api/llm/providers/{provider_id} | Super Admin | Changes display_name, description, sort_order, credit_available_status, token_limit. Only fields sent change. (line 62) |
| PATCH | /api/llm/providers/{provider_id}/status | Super Admin | Switches a provider on or off. Models keep their own status. (line 69) |
| GET | /api/llm/providers/{provider_id}/delete-impact | Super Admin | Read only. Returns model count, model codes, allocation count and the tenants that would lose access. (line 77) |
| DELETE | /api/llm/providers/{provider_id}?confirm=NAME | Super Admin | Hard delete of the provider, its key, its models and every tenant allocation of them. confirm must equal the provider display name. (line 83) |
| PUT | /api/llm/providers/{provider_id}/credential | Super Admin | Stores a new API key, encrypted. Write only. (line 96) |
| DELETE | /api/llm/providers/{provider_id}/credential | Super Admin | Removes the stored key. (line 109) |
| POST | /api/llm/providers/{provider_id}/credential/validate | Super Admin | Decrypts the key in memory and makes one read-only model-list call to the provider. Saves the result. (line 114) |
| GET | /api/llm/models?provider_id= | Super Admin | Lists models, optional filter by provider. (line 124) |
| POST | /api/llm/models | Super Admin | Creates one model. Status 201. URL is not checked against the provider on this route. (line 129) |
| GET | /api/llm/models/{model_id} | Super Admin | Returns one model. (line 134) |
| PATCH | /api/llm/models/{model_id} | Super Admin | Changes model fields. provider_id, model_code and api_base_url cannot change. (line 139) |
| PATCH | /api/llm/models/{model_id}/status | Super Admin | Switches a model on or off. (line 146) |
| PATCH | /api/llm/models/{model_id}/deprecate | Super Admin | Sets or clears is_deprecated. Default body value is true. (line 153) |

There is no delete route for a single model (tests/test_api.py, test_models_and_allocations_have_no_delete_route).

#### Data

Table sa_llm_providers (app/modules/llm_registry/models.py):
- id uuid primary key, default gen_random_uuid().
- provider_code varchar(50), unique (uq_sa_llm_providers_provider_code), check regex ^[a-z0-9][a-z0-9_-]{1,49}$.
- display_name varchar(100), description text null, sort_order int default 0, is_active bool default true.
- token_limit bigint null, check null or >= 0. Null means no limit set; then no tenant can be given tokens from the provider.
- credential_name varchar(100) null.
- encrypted_api_key bytea null and encryption_nonce bytea null. Check ck_sa_llm_providers_key_pair: both null, or both set with a nonce of 12 bytes.
- key_status varchar(20) default 'unchecked', check in (unchecked, valid, rejected). last_validated_at timestamptz null.
- credit_available_status varchar(20) default 'unknown', check in (available, exhausted, unknown). credit_status_checked_at timestamptz null.
- created_at, updated_at timestamptz default now().

Table sa_llm_models:
- id uuid primary key. provider_id uuid not null, foreign key to sa_llm_providers.id, ON DELETE RESTRICT.
- model_code varchar(150), display_name varchar(150), description text null.
- api_base_url text not null. The URL belongs to the model.
- supports_reasoning bool default false, supported_reasoning_efforts jsonb null, default_reasoning_effort varchar(30) null.
- supports_vision default false, supports_tools default false, supports_streaming default true.
- context_window int null, max_output_tokens int null, both check null or > 0.
- is_active default true, is_deprecated default false, sort_order default 0, created_at, updated_at.
- Unique (provider_id, model_code, api_base_url). Unique (id, provider_id), used by allocation foreign keys.
- Check: default_reasoning_effort is null or supports_reasoning is true.
- Indexes: idx_sa_llm_models_provider_id, idx_sa_llm_models_provider_active.

Migrations in the shared Alembic chain (alembic/versions): b3f9d1a7c852 (registry, seeds five providers openai, anthropic, google, groq, openrouter, all inactive, no keys, no models), c9a4e2d7f136 (key_status), d3e7b1f5a924 (delete audit actions), e5a1c8d2f937 (URL moves from provider to model; placeholder https://unset.invalid for a model whose provider had no URL), f7c2d9a4b618 (drops view sa_llm_tenant_available_models and function sa_llm_can_use_model), q9c4e6a8b730 (token_limit and the action llm_balance_updated). Whether these are applied on any server is [TO CONFIRM].

#### Business rules

1. Provider code must match ^[a-z0-9][a-z0-9_-]{1,49}$ and be unique. A duplicate returns 409.
2. A provider is created off. Creating with is_active true returns 409 "Add an API key first".
3. A provider can be switched on only while it has a stored key (409 otherwise). Switching off is always allowed.
4. The first key stored on a provider switches it on. Replacing a key leaves the on or off state as it was.
5. Removing a key switches an active provider off and switches it off for every tenant (tenant rows and limits are kept).
6. Switching a provider off disables it for every tenant in the same transaction and keeps tenant model rows and limits. Switching it on again gives it to no tenant.
7. API key rules: 8 to 4096 characters, no whitespace inside. The key is encrypted with AES-256-GCM before storage, with the provider id as associated data and a fresh 12-byte nonce. No schema returns the key, ciphertext or nonce; the provider reply shows has_credential only.
8. If encryption is not configured on the server, the call returns 503 and stores nothing.
9. A new or replaced key sets key_status to unchecked and clears last_validated_at.
10. Validate needs a stored key (409 if none) and at least one model (409 if none). The key is checked at the URL of the provider's first model (order by sort_order, model_code).
11. Validate outcome valid or rejected (HTTP 401 or 403) saves key_status and last_validated_at. A credit result saves credit_available_status and credit_status_checked_at: an answer means available, HTTP 429 means exhausted. Any other failure saves nothing. If the key changed during the call, the answer is dropped.
12. Model API URL rules: https only, plain host, no user or password, no query, fragment, parameters or spaces; host not localhost or ending in .localhost, .local or .internal; private, loopback, link-local, multicast, reserved and unspecified IP addresses refused. Scheme and host are lower-cased and a trailing slash is removed. Maximum 500 characters. Before a key is sent, every address the host resolves to must be public.
13. Provider calls use no redirects, a 10 second timeout (TIMEOUT_SECONDS) and the User-Agent "HiHelloSuperAdmin/1.0 (model registry check)". A firewall page (HTTP 403 with cloudflare or error 1010 text) is reported as a firewall block and saves nothing.
14. Model list is read per provider code. anthropic: GET {url}/v1/models with x-api-key and anthropic-version 2023-06-01, paged by after_id. google: GET {url}/v1beta/models with x-goog-api-key, names stripped of "models/", paged by nextPageToken. Any other code, including openrouter: GET {url}/models with a Bearer key, then if that gives no usable answer, the Anthropic way. OpenRouter key is first checked at {url}/auth/key because its list is public.
15. Read limits: 10 pages, 5 MiB, page size 1000. When ways disagree: valid beats rejected, rejected beats another failure, another failure beats not found. A 429 anywhere marks credit exhausted. The provider reply body is never logged or returned.
16. A model code is valid only if it is in the URL's list, exact and case sensitive. One exception: for provider code anthropic, an undated code is valid when the code plus "-" plus 8 digits is listed.
17. Setup request shape: exactly one of provider_id (existing) or provider (new); provider_edit only with provider_id; no repeated (model_code, api_base_url) pair; no repeated model_id; a new provider cannot send model_id; at most 100 models; at most 10 distinct URLs; a new provider needs at least one model; unknown fields are refused.
18. Setup needs a key for a new provider or a provider with none (422). For a provider with a key, leaving the key out keeps it.
19. Setup checks each distinct URL that has a new or changed model once. A model whose code and URL are unchanged is not checked again. A new key with no new model is checked at an existing model URL; with no model at all the call returns 422.
20. If any URL fails (rejected, unreachable, 429, firewall), setup saves nothing and returns saved false, with each planned model listed as rejected. Exception: when the stored key was used, a rejection (key_status rejected, audit llm_key_rejected) and a credit result (audit llm_credit_status) are still saved.
21. If every URL answers, models whose code is not in their own URL's list are skipped and reported; the rest are saved. After a full success key_status is valid, last_validated_at is set and credit is available.
22. A new model made in setup has display_name, description, api_base_url and is_active only (is_active default true). Reasoning, vision, tools, streaming, context window, max output tokens and sort_order are set through POST or PATCH /api/llm/models.
23. Same (provider, model_code, api_base_url) twice returns 409 on create and is refused in setup as "already has this model at this URL".
24. Model reasoning rules: supported_reasoning_efforts needs supports_reasoning and at least one non-blank level; default_reasoning_effort needs supports_reasoning and must be in the efforts list when efforts are given. Setting supports_reasoning to false clears efforts and default.
25. Numeric limits: sort_order 0 to 100000; context_window and max_output_tokens greater than 0 and at most 100,000,000; token_limit 0 to 9,000,000,000,000,000,000.
26. PATCH with no fields returns 400 "There is nothing to save". null for display_name, sort_order, token_limit or credit_available_status on a provider returns 422. null for display_name, supports_reasoning, supports_vision, supports_tools, supports_streaming or sort_order on a model returns 422.
27. A provider token_limit change goes through apply_token_limit: the same number writes nothing. A change on an existing provider cannot go below what tenants already hold (409). The check runs in setup before any provider call.
28. Hard delete needs confirm equal to the provider display name after trimming (422 otherwise). It deletes, in one transaction: tenant model allocations, models, tenant provider allocations, provider. Any error rolls everything back. Audit rows keep a copy of what was removed, never the key.
29. Model availability (is_globally_available) means provider active and model active and model not deprecated. It does not mention keys or tenants.
30. Access rule (access.py): a tenant can use a model now when the allocation exists and is enabled, the tenant provider allocation is enabled, the model is active and not deprecated, the provider is active and has a key, and now() is inside period_start and period_end when set. credit_available_status is not part of the rule.

#### Audit actions written

llm_provider_created, llm_provider_updated, llm_provider_enabled, llm_provider_disabled, llm_provider_deleted, llm_key_set, llm_key_replaced, llm_key_removed, llm_key_validated, llm_key_rejected, llm_credit_status, llm_balance_updated (provider token limit change), llm_model_created, llm_model_updated, llm_model_enabled, llm_model_disabled, llm_model_deprecated, llm_model_undeprecated, llm_model_deleted, llm_alloc_deleted (tenant rows removed by a provider delete). Switching a provider off also writes llm_palloc_disabled per tenant (see 5.7). Rows are written in the same transaction as the change. The actor is the Super Admin email. A refused setup writes no audit rows.

#### Settings used

LLM_KEY_ENCRYPTION_KEY (settings.llm_key_encryption_key in app/core/config.py): base64 of 32 bytes, the master key for provider API keys. No key versioning. Losing it means keys must be entered again (app/core/crypto.py).

#### Tests

| File | Test functions | What it covers |
|---|---|---|
| tests/test_api.py | 43 | Tenant isolation, duplicates, negative limits, key never returned or stored plain, audit has no secret, every route needs Super Admin, provider on and off rules, URL guards |
| tests/test_setup.py | 65 | Setup flow, per-URL model check, rollback, audit, and the model-list readers (OpenAI way, Anthropic way, Google way, OpenRouter, paging, 429, oversized reply, private host, alias rule) |
| tests/test_setup_edges.py | 27 | URL shapes, 100 model cap, 10 URL cap, unknown fields, repeats, no change to tenant allocations |
| tests/test_key_status.py | 16 | key_status and credit status values, backfill migration |
| tests/test_delete.py | 20 | Hard delete, confirm name, impact, midway failure, audit per provider, model and tenant, no key in audit |
| tests/test_access_rule.py | 15 | The one access rule and its switches |
| tests/test_firewall.py | 17 | Firewall page is not a rejected key. Counted only, not read in detail |
| tests/test_crypto.py | 9 | Encryption helpers. Counted only, not read in detail |
| tests/test_migration.py | 5 | Seed of five inactive providers, audit table change, downgrade, foreign keys RESTRICT, indexes |
| tests/test_model_url_migration.py | 12 | Migration e5a1c8d2f937 up, down, up on a database with rows |
| tests/test_drop_view_migration.py | 9 | Migration f7c2d9a4b618 up and down, code rule equals the old view |
| tests/test_llm_frontend_contract.py | 5 | Frontend llm-api.ts against backend schemas and routes |

tests/test_provider_balance.py (15 tests) covers STT and TTS balances only. It has no LLM content.

#### Open items

- [TO CONFIRM] Documentation conflict: "Nothing is hard-deleted" (app/modules/llm_registry/service.py line 4) and "Never hard-deleted" for models (models.py, LlmModel docstring) against the hard delete of a provider and its models (service.py, delete_provider).
- RISK credit_available_status is stored and shown only. A 429 sets exhausted and nothing blocks use (models.py docstring, access.py lines 14 and 15).
- [TO CONFIRM] can_use_model (access.py line 48) has no caller in app code. Only tests call it.
- [TO CONFIRM] validators.validate_key is called in app code only for openrouter (catalog.py line 172). Its other branches have no app caller.
- RISK validators.py docstring: the host is resolved twice (here and in the HTTP client), so a hostile DNS server could answer differently. Marked "[TO CONFIRM]" in the code as accepted for now.
- [TO CONFIRM] The tenant app (outside this repo) must apply the same access rule (access.py docstring). The repo does not prove it does.
- [TO CONFIRM] No frontend caller for POST /api/llm/models was checked; the setup form does not set reasoning, vision, tools, streaming, token fields or sort_order for new models.
- [TO CONFIRM] tests/test_access_rule.py docstring still says "real database view and function", while a test in the same file asserts the view is gone.

### 5.7 LLM allocations (tenant providers, models, token pool)

#### Purpose

The Super Admin gives an LLM provider to a tenant first, then its models, and sets one token total per tenant and provider. Source docstring (app/modules/llm_allocations/service.py): "This is assignment and a ceiling only. Nothing here counts, reserves or deducts tokens." The tenant is always named in the URL by the Super Admin, never in a request body.

#### Status

Built in code: 8 routes, provider step, model on and off, per-tenant token total, strict token pool against the provider limit set in Settings. Tests exist for all of these (nothing was run for this document). The Agent Config page uses the llm-models routes and the Tokens page uses the llm-limits routes (frontend/app/components/agent-studio/llm-api.ts). Four per-model routes have no frontend caller found. Token use at run time is not counted or enforced in this backend.

#### API routes

No router prefix. Every route is guarded by require_super_admin. Source: app/modules/llm_allocations/router.py.

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/tenants/{tenant_id}/llm-allocations | Super Admin | Lists the tenant's per-model allocation rows. (line 24) |
| POST | /api/tenants/{tenant_id}/llm-allocations | Super Admin | Creates one per-model allocation. Body: model_id, token_limit, is_enabled, period_start, period_end. A tenant_id in the body is refused. Status 201. (line 29) |
| GET | /api/tenants/{tenant_id}/llm-models | Super Admin | Every registry model with this tenant's on or off, plus providers with the tenant's on or off and token total. Feeds Agent Config. (line 36) |
| PUT | /api/tenants/{tenant_id}/llm-models | Super Admin | Saves staged providers and models in one transaction. Body: enabled {model_id: bool}, providers {provider_id: bool}. (line 42) |
| GET | /api/tenants/{tenant_id}/llm-limits | Super Admin | Providers given to the tenant, each with tenant token total, provider limit, total given to all tenants, and what is left. Feeds the Tokens page. (line 50) |
| PUT | /api/tenants/{tenant_id}/llm-limits | Super Admin | Saves staged token totals in one transaction. Body: limits {provider_id: int}. (line 56) |
| PATCH | /api/llm-allocations/{allocation_id} | Super Admin | Changes token_limit, period_start, period_end of one per-model allocation. (line 64) |
| PATCH | /api/llm-allocations/{allocation_id}/status | Super Admin | Switches one per-model allocation on or off. (line 71) |

#### Data

Table sa_tenant_llm_provider_allocations (app/modules/llm_allocations/models.py): one row per tenant and provider.
- id uuid primary key. tenant_id uuid not null (foreign key to tenants.id is in the migration only). provider_id uuid not null, foreign key to sa_llm_providers.id, ON DELETE RESTRICT.
- is_enabled bool default false. token_limit bigint not null default 0, check >= 0. created_at, updated_at.
- Unique (tenant_id, provider_id). Indexes on tenant_id and on (tenant_id, is_enabled).
- Migration n6e0f8b2d397 created it and backfilled a row for every tenant and provider that already had a model allocation. Applied state: [TO CONFIRM].

Table sa_tenant_llm_allocations: one row per tenant and model.
- id uuid primary key. tenant_id uuid not null. model_id uuid not null, foreign key to sa_llm_models.id, ON DELETE RESTRICT. provider_id uuid not null.
- token_limit bigint not null, check >= 0. Code comment: "No longer used: the token limit is per tenant and provider. Kept so no data is lost."
- is_enabled bool default true. period_start, period_end timestamptz null. Check: period_end is after period_start when both are set.
- Unique (tenant_id, model_id).
- Composite foreign key (model_id, provider_id) to sa_llm_models (id, provider_id), RESTRICT: the provider on the row is the model's own provider.
- Composite foreign key (tenant_id, provider_id) to sa_tenant_llm_provider_allocations (tenant_id, provider_id), RESTRICT: a model row cannot exist without the tenant's provider row.
- Indexes: tenant_id, (tenant_id, is_enabled), (tenant_id, provider_id).

Also read: tenants (id, status). Tenant status values: onboarding, active, suspended (app/modules/tenants/schemas.py).

#### Business rules

1. A provider can be switched on for a tenant only while it is on in Settings (409 otherwise). Switching it off for a tenant is always allowed.
2. Switching a provider off for a tenant keeps the tenant's model rows and token total. The access rule then stops returning the models. They return when the provider is switched on again.
3. Switching a provider off in Settings, or removing its key, switches it off for every tenant in the same transaction. Switching it on in Settings gives it to nobody.
4. A model can be switched on for a tenant only when: its provider is on in Settings (unless the model is already on), the model is active and not deprecated (409), and the tenant has the provider on (409). A model already on is left alone.
5. A new model allocation made by PUT llm-models gets token_limit 0 and is_enabled true. Switching a model off keeps the row.
6. PUT llm-models needs at least one provider or one model. At most 500 models and 50 providers per call. Providers are applied first, in sorted id order, so a provider and its models can be switched on in one save. Unknown provider or model ids return 422. All of it is applied or none of it.
7. PUT llm-models and PUT llm-limits refuse a suspended tenant with 409. An unknown tenant returns 404. Both lock the tenant row first.
8. GET llm-models hides a model that is off or deprecated unless this tenant still has it on, so it can be switched off.
9. Each model in GET llm-models carries is_usable, taken from the access rule in 5.6. The reply carries no key.
10. Token pool, strict: the token_limit of the provider in Settings (sa_llm_providers.token_limit) is a fixed total. All tenants that have the provider on cannot hold more together. A save that goes over returns 409 and changes nothing.
11. A provider with no token_limit gives nothing: any tenant amount above 0 returns 409. An amount of 0 always fits.
12. Room is worked out as provider limit minus the sum of the other tenants' enabled amounts, with a floor of 0. The provider row is locked while this is added up, so two saves at the same time cannot both take the last tokens.
13. Only enabled tenant rows count toward what is given. A tenant that switched the provider off does not count.
14. Switching a provider back on for a tenant checks the kept number again: it must still fit.
15. A tenant total can be set only for a provider the tenant has on (409 otherwise). PUT llm-limits accepts 1 to 50 providers, each 0 to 9,000,000,000,000,000,000. A number that did not change writes no audit row. All of it is applied or none of it.
16. The provider limit in Settings cannot be set below what tenants hold now (409). See 5.6 rule 27.
17. Per-model routes: create needs the tenant's provider row to exist (409), and enabled when is_enabled is true; a duplicate (tenant, model) returns 409; period_end must be after period_start and dates need a time zone (422); enabling needs the provider on in Settings and on for the tenant. Create does not check a suspended tenant and does not apply the pool rule.
18. A request body with an unknown field is refused (extra forbidden) on all allocation request schemas.

#### Audit actions written

llm_alloc_created, llm_alloc_updated, llm_alloc_enabled, llm_alloc_disabled, llm_palloc_enabled, llm_palloc_disabled, llm_palloc_limit. Rows carry the tenant id. entity_type is llm_allocation or llm_provider_allocation. llm_palloc_disabled written by a Settings switch-off carries details.cause "the provider was switched off in Settings". A repeat save of the same state writes nothing. Related actions from 5.6: llm_balance_updated, llm_alloc_deleted.

#### Settings used

None specific to this module. It uses the database session and the Super Admin bearer token only.

#### Tests

| File | Test functions | What it covers |
|---|---|---|
| tests/test_llm_provider_allocations.py | 31 | Provider step, Settings off cascade, limits list and save, suspended tenant, no token returns 401, database refuses model row without provider row, migration n6e0f8b2d397 backfill and downgrade |
| tests/test_llm_token_pool.py | 28 | Provider token limit, strict pool, race of two tenants, audit text, merge and single-head checks, migration q9c4e6a8b730 up and down with data |
| tests/test_tenant_models.py | 17 | Agent Config endpoints, all or nothing save, hidden models, suspended tenant, single-allocation routes follow the same rules |
| tests/test_llm_frontend_contract.py | 5 | llm-api.ts against backend routes and schemas |
| tests/test_api.py | 43 (shared with 5.6) | Tenant isolation, duplicate allocation, negative token_limit, period rule |
| tests/test_access_rule.py | 15 (shared with 5.6) | The access rule |

#### Open items

- [TO CONFIRM] Four per-model routes (list, create, patch, status under llm-allocations) have no frontend caller. A grep of frontend ts and tsx files found no "llm-allocations" string. They are tested.
- RISK sa_tenant_llm_allocations.token_limit is documented as not used (models.py), yet the create route requires it and the replies return it. No consumer was found in backend.
- RISK create_allocation does not check a suspended tenant and does not apply the pool rule (service.py, create_allocation).
- [TO CONFIRM] period_start and period_end can be set only through the per-model routes. The access rule honours them. No UI caller was found.
- [TO CONFIRM] Who consumes tokens and enforces the tenant ceiling at run time is outside this backend.

### 5.8 Knowledge Base settings

#### Purpose

The Super Admin switches the Knowledge Base on or off for a tenant and sets two upload limits. Source docstring (app/modules/kb_settings/models.py): "No row means 'disabled, with the default limits'... The tenant app reads this table to apply the limits to new uploads."

#### Status

Built in code: 2 routes, one table, audit rows. Tests exist (nothing was run for this document). How the tenant app uses the status and limits is [TO CONFIRM] (no tenant app code in this repo).

#### API routes

Router prefix /tenants, full prefix /api/tenants. Guard: require_super_admin. Source: app/modules/kb_settings/router.py.

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/tenants/{tenant_id}/kb-settings | Super Admin | Returns tenant_status, configured (false when the tenant has no row), status, max_file_size_mb, max_number_of_files, and the limit rules (min, max, default, presets). 404 for an unknown tenant. (line 15) |
| PUT | /api/tenants/{tenant_id}/kb-settings | Super Admin | Saves status and both limits in one transaction. Body: status, max_file_size_mb, max_number_of_files. (line 20) |

#### Data

Table sa_kb_details (app/modules/kb_settings/models.py, migration a4f1c8e2b937):
- tenant_id uuid primary key. Foreign key to tenants.id with ON DELETE RESTRICT (fk_sa_kb_details_tenant_id, in the migration).
- max_file_size_mb int not null default 20, check BETWEEN 5 AND 25.
- max_number_of_files int not null default 10, check BETWEEN 5 AND 15.
- status varchar not null default 'disabled', check in ('enabled','disabled').
- created_at, updated_at timestamptz default now().
- One row per tenant. No row reads as disabled, 20 MB, 10 files.

#### Business rules

1. The file size limit is a whole number from 5 to 25 (MB). Default 20. Presets returned to the screen: 5, 10, 15, 20, 25.
2. The number of files limit is a whole number from 5 to 15. Default 10. Presets returned: 5, 10, 15.
3. Status is enabled or disabled. Default disabled.
4. The save body takes strict integers only: 12.5, "12" and true are refused. Unknown fields are refused. Values outside the range are refused and nothing is written.
5. Presets are returned for the screen. The server accepts any whole number inside the min and max.
6. A suspended tenant cannot be changed: 409 "This tenant is switched off...". An unknown tenant returns 404.
7. A save locks the tenant row first, so two saves for the same tenant run one after the other. The first save creates the row. Later saves update the same row.
8. The save writes one audit row for each thing that changed (status, limits). A repeat save with the same values writes nothing. Saving the defaults for a tenant with no row writes nothing.
9. The database refuses a tenant delete while the tenant has a row (RESTRICT).

#### Audit actions written

kb_alloc_enabled, kb_alloc_disabled (status change, old and new status), kb_alloc_limits (limit change, label "N MB, M files"). entity_type kb_settings, entity_id is the tenant id, tenant_id set. The audit category is allocation (Agent Config).

#### Settings used

None specific to this module.

#### Tests

| File | Test functions | What it covers |
|---|---|---|
| tests/test_kb_settings.py | 18 | Defaults, database range checks, one row per tenant, tenant must exist, read without row, 404, sign-in needed, create then update, per-tenant rows, refused values write nothing, suspended tenant, audit rows per change, repeat save logs nothing, audit screen category, migration downgrade keeps audit rows |

#### Open items

- [TO CONFIRM] What the status "enabled" switches in the tenant app, and how the tenant app applies the limits, is not shown in this repo.
- [TO CONFIRM] There is no route that lists Knowledge Base settings across tenants. Only per-tenant GET and PUT exist.
- [TO CONFIRM] Whether migration a4f1c8e2b937 is applied on any server.

### 5.9 Modules and access caps (Enable Modules, Edit or View)

#### Purpose

The Super Admin switches pages (modules) on or off for a tenant, sets each module to Edit or View, and lowers sub-pages, tabs and actions to View. Source docstring (app/modules/tenant_modules/service.py): "A child can never be higher than its parent: the level that applies is the lowest on the chain module > sub-page > tab or action." Edit is the default everywhere. Only View is stored below the module.

#### Status

Built in code: 2 routes, module level storage, View caps for sub-pages, tabs and actions, catalogue of 4 sub-pages, 8 tabs and 18 actions, all under the module agent_studio. Tests exist (nothing was run for this document). Only the module agent_studio has sub-page and item controls (CAP_PAGES in app/modules/tenant_modules/catalogue.py). Other modules show an empty item list. Which items the tenant app enforces is [TO CONFIRM].

#### API routes

Router prefix /tenants, full prefix /api/tenants. Guard: require_super_admin. Source: app/modules/tenant_modules/router.py.

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/tenants/{tenant_id}/modules | Super Admin | Returns tenant_status, has_admin, and every page with enabled, level, and items. Each item has key, name, kind (sub_page, tab, action), parent, level (saved for the item) and effective (lowest on the chain). (line 14) |
| PUT | /api/tenants/{tenant_id}/modules | Super Admin | Saves staged page switches and levels in one transaction. Body: enabled {page_key: bool}, levels {key: "view" or "edit"}. At least one of the two is required. (line 19) |

#### Data

Table sa_access_items (app/modules/tenant_modules/models.py, migration y9f5b1d3e607): platform-wide, no tenant_id.
- id uuid primary key (fixed ids, same on every database). key varchar(200) not null, unique (uq_sa_access_items_key). name varchar(120) not null.
- kind varchar not null, check in ('tab','action').
- sub_page_id uuid not null, foreign key to sub_pages.id ON DELETE RESTRICT (in the migration).
- sort_order int default 0. is_active bool default true (false retires an item and keeps history). created_at.

Table sa_tenant_access_caps: a row means View. No row means no cap.
- id uuid primary key. tenant_id uuid not null (foreign key to tenants.id ON DELETE CASCADE, in the migration).
- sub_page_id uuid null (foreign key to sub_pages.id RESTRICT, in the migration). item_id uuid null, foreign key to sa_access_items.id ON DELETE CASCADE.
- level varchar not null default 'view', check level IN ('view').
- Check: exactly one of sub_page_id and item_id is set.
- granted_by varchar(320) null. created_at, updated_at.
- Unique (tenant_id, sub_page_id). Unique (tenant_id, item_id). Index on tenant_id.

Table sa_tenant_page_access (migration 8d3b6f1a4c27): one row means the tenant has the page.
- id uuid primary key. tenant_id uuid not null (foreign key to tenants.id ON DELETE CASCADE, in the migration). page_id uuid not null (foreign key to pages.id RESTRICT, in the migration).
- level varchar not null default 'edit', check in ('view','edit'). granted_by varchar(320) null. created_at, updated_at.
- Unique (tenant_id, page_id). Index on tenant_id.

SaaS tables the module reads or writes by SQL, not owned here: pages, sub_pages (read, filter admin_only = false), users (read admin user), user_page_access (insert, update level, delete), tenants (read status).

Catalogue, exact keys (seeded by migrations y9f5b1d3e607 and z0a6c2e4f718, checked against tests/test_tenant_access_levels.py):

Sub-pages (4): agent_studio.agents, agent_studio.tools, agent_studio.knowledge_base, agent_studio.regression_tests.

Tabs (8, all under agent_studio.agents):
- agent_studio.agents.tab.basic_settings (Basic Settings)
- agent_studio.agents.tab.voice_models (Voice & Models)
- agent_studio.agents.tab.tools (Tools)
- agent_studio.agents.tab.transfers (Transfers)
- agent_studio.agents.tab.advanced_settings (Advanced Settings)
- agent_studio.agents.tab.background_audio (Background Audio)
- agent_studio.agents.tab.post_call_analysis (Post-Call Analysis)
- agent_studio.agents.tab.advanced_analytics (Advanced Analytics)

Actions (18):
- Agents (6): agent_studio.agents.action.test_agent (Test Agent), agent_studio.agents.action.publish (Publish and Unpublish), agent_studio.agents.action.revert_version (Revert to a version), agent_studio.agents.action.new_agent (New Agent), agent_studio.agents.action.edit_details (Edit name and category), agent_studio.agents.action.delete_agent (Delete agent).
- Tools (4): agent_studio.tools.action.new_tool (New tool), agent_studio.tools.action.edit_tool (Edit tool), agent_studio.tools.action.delete_tool (Delete tool), agent_studio.tools.action.test_tool (Test tool).
- Knowledge Base (4): agent_studio.knowledge_base.action.new_collection (New collection), agent_studio.knowledge_base.action.delete_collection (Delete collection), agent_studio.knowledge_base.action.upload_documents (Upload documents), agent_studio.knowledge_base.action.delete_documents (Delete documents).
- Regression Tests (4): agent_studio.regression_tests.action.new_scenario (New scenario), agent_studio.regression_tests.action.build_scenario (Build scenario), agent_studio.regression_tests.action.delete_scenario (Delete scenario), agent_studio.regression_tests.action.run_suite (Run suite).

Total in the catalogue: 4 sub-pages plus 26 items (8 tabs and 18 actions) equals 30. Migration y9f5b1d3e607 seeds 8 tabs and 3 actions. Migration z0a6c2e4f718 adds 15 actions.

#### Business rules

1. Levels are view and edit. Edit is the default. A module level is stored in sa_tenant_page_access. A View on a sub-page, tab or action is a row in sa_tenant_access_caps. Edit on an item deletes its cap row.
2. The level that applies (effective) is the lowest on the chain module, sub-page, tab or action. View is below Edit.
3. A child cannot be raised to Edit while a level above it is View (422). Only an actual change to Edit is checked. Resending an item that is already Edit is not refused.
4. Lowering a parent changes nothing on its children. They keep their own choice. Raising the parent gives each child its own choice back.
5. Switching a module on writes its page row at the level asked, else the level it already has, else Edit. It also writes user_page_access rows for the tenant admin, one per sub-page of the page, at level edit.
6. Switching a module off deletes its page row and every user_page_access row (admin and users) for its sub-pages. The caps stay and apply again when the module is switched on.
7. A save never lowers a module level that is not named in levels.
8. A level for a module that is being switched off in the same save returns 422. A level for a module the tenant does not have returns 422 ("Switch ... on before setting its level").
9. An unknown page key in enabled returns 422. An unknown key in levels returns 422. A level other than view or edit is refused. An empty save is refused.
10. A suspended tenant cannot be changed (409). An unknown tenant returns 404.
11. Every save needs a tenant admin user (first users row with role admin, by created_at). With none, the save returns 409 "This tenant has no admin user yet". This applies to level-only saves too.
12. A retired item (is_active false) is hidden from the list and its cap is ignored.
13. A new row in sa_access_items shows on the screen by itself and can be capped, but the tenant app must also say what the item guards (code comment in app/modules/tenant_modules/catalogue.py).
14. Control stops at the tab. There is no item for a single setting inside a tab.
15. One save is one transaction. All of it is applied or none of it. A save groups its audit rows with one save_id.
16. Pages already in the wanted state are written again without an audit row, so a save also repairs the admin's rows (service.py docstring).
17. Module switches write granted_by with the Super Admin email on cap and page rows. The user_page_access granted_by uses the Super Admin's users.id when the email has a users row, else null.

#### Audit actions written

page_enabled and page_disabled (one per page that really changed; old and new are on or off and the page name; the snapshot holds save_id and the page state). access_level_changed (one per module, sub-page, tab or action whose level really changed; labels "Name: View" or "Name: Edit"; details hold item path, name, kind, parent, old and new level, save_id). Category: access. Rows carry the tenant id.

#### Settings used

None specific to this module.

#### Tests

| File | Test functions | What it covers |
|---|---|---|
| tests/test_tenant_access_levels.py | 38 | Exact catalogue list, default Edit, View caps stored and audited, no-op writes nothing, parent and child rule, module off keeps caps, unknown item, bad level, empty save, suspended tenant, table constraints (kind, one target, only view, uniqueness, cascade on tenant delete), retired item ignored, new item shows, second migration adds and removes only its own rows |

No separate test file for page switching alone was found in the test listing. Page enable and disable are covered inside this file and in the audit tests. The audit tests were not read in detail: [TO CONFIRM].

#### Database users and grants

Source: docs/db-grants.sql. The application user sa_app gets SELECT, INSERT, UPDATE, DELETE on sa_tenant_page_access and sa_tenant_access_caps (line 25 and line 29). On the SaaS tables it gets SELECT on pages, sub_pages, tenants and users; SELECT, INSERT, DELETE on user_page_access; UPDATE on the column level of user_page_access. The tenant app user needs SELECT on sa_tenant_access_caps to apply the View caps. The table sa_access_items is not named in any GRANT line of the file. The same file lists sa_kb_details for sa_app and says the tenant app user needs SELECT on it. The full grants section is written elsewhere in this document.

#### Open items

- RISK sa_access_items has no GRANT line in docs/db-grants.sql, but the module reads it on every GET and PUT (load_catalogue in app/modules/tenant_modules/catalogue.py). Whether sa_app can read it on a server is [TO CONFIRM].
- [TO CONFIRM] Which catalogue items the tenant app enforces. Migration z0a6c2e4f718 says a View cap on an item the tenant app does not check yet changes nothing for the tenant.
- [TO CONFIRM] Dead code: _enabled_page_ids (app/modules/tenant_modules/service.py, line 47) is never called. The constants KIND_TAB, KIND_ACTION and LEVELS in catalogue.py are not used by the service.
- RISK A save needs a tenant admin user even to change only a level (409 otherwise).
- [TO CONFIRM] Foreign keys to SaaS tables (tenants, pages, sub_pages) are known from migration text only, not from the model classes.
- [TO CONFIRM] Whether migrations y9f5b1d3e607, z0a6c2e4f718 and 8d3b6f1a4c27 are applied on any server.

### 5.10 Speech to text (STT): registry and tenant allocations

Code: app/modules/stt and app/modules/stt_allocations. Tests: the test_stt files in tests/. All paths below are relative to backend/.

#### Purpose

- The Super Admin keeps a registry of STT providers, their versions and their models. Each provider has one API key, stored encrypted.
- The Super Admin gives a provider to a tenant first, with an amount in credits or minutes. Then the Super Admin gives that provider's models to the tenant.
- The code states the scope: "Permission only: no tokens, minutes, limits, dates or usage live here" (stt_allocations/models.py L14).
- Nothing is checked with the provider. The module makes no network call (stt/service.py L8). A key, a model name and a balance are saved as typed.
- No tenant-facing route exists. No route calls a speech provider. Runtime use of a model happens outside this backend [TO CONFIRM].

#### Status

- Built: the registry (17 routes), the tenant allocations (9 routes), the one access rule, the strict provider pool, audit rows for every change, and 224 test functions in 10 files.
- Not in this module: any call to a provider, any key decryption, any usage metering or deduction, any tenant-facing route.
- Nothing was run for this document, so no test result is stated. No migration is claimed as applied anywhere.

#### API routes

The registry router is mounted at /api/stt (app/api/router.py L30). The allocations router has no prefix and writes its full paths (app/api/router.py L31). The whole API sits under /api (app/main.py L27). Every route uses the guard require_super_admin (app/core/deps.py L6): it needs an Authorization Bearer token, answers 401 "Authentication required" without one, and returns the token subject (the Super Admin email) as the actor.

Registry routes (stt/router.py):

| Method | Path | Who may call | What it does |
|---|---|---|---|
| POST | /api/stt/providers/setup (L34) | Super Admin | One save for a provider, its key, balance, versions, model names, and changes to existing versions and models. All or nothing. Reply has Cache-Control no-store and never holds the key. |
| GET | /api/stt/providers (L45) | Super Admin | List providers with has_credential, model_count, version_count and the typed balance. |
| GET | /api/stt/providers/{provider_id} (L50) | Super Admin | One provider. |
| PATCH | /api/stt/providers/{provider_id} (L55) | Super Admin | Change display_name, description or sort_order. |
| PATCH | /api/stt/providers/{provider_id}/status (L62) | Super Admin | Switch a provider on or off. |
| GET | /api/stt/providers/{provider_id}/models (L70) | Super Admin | List the provider's models. |
| GET | /api/stt/providers/{provider_id}/delete-impact (L76) | Super Admin | Show what a delete would remove and whether it is allowed. Changes nothing. |
| DELETE | /api/stt/providers/{provider_id}?confirm=name (L82) | Super Admin | Delete the provider, its key, versions and models. confirm must equal the provider name. |
| PUT | /api/stt/providers/{provider_id}/credentials (L95) | Super Admin | Write a new API key (write only, no-store reply). |
| DELETE | /api/stt/providers/{provider_id}/credentials (L108) | Super Admin | Delete the stored key and switch the provider off. |
| GET | /api/stt/versions (L114) | Super Admin | List versions with model counts. Optional query provider_id. |
| GET | /api/stt/models (L121) | Super Admin | List models. Optional filters provider_id, deprecated, active. |
| GET | /api/stt/models/{model_id} (L132) | Super Admin | One model. |
| PATCH | /api/stt/models/{model_id} (L137) | Super Admin | Change display_name, description or sort_order. The model code never changes. |
| DELETE | /api/stt/models/{model_id} (L144) | Super Admin | Delete a model. Reply 204. |
| PATCH | /api/stt/models/{model_id}/status (L151) | Super Admin | Switch a model on or off. |
| PATCH | /api/stt/models/{model_id}/deprecate (L159) | Super Admin | Set or clear the deprecated flag. |

Allocation routes (stt_allocations/router.py):

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/tenants/{tenant_id}/stt-allocations (L26) | Super Admin | List the tenant's model allocations with is_usable. 404 if the tenant is missing. |
| POST | /api/tenants/{tenant_id}/stt-allocations (L31) | Super Admin | Give one model to a tenant. Body: model_id, is_enabled (default true). Reply 201 when created, 200 when the row already existed. |
| PUT | /api/tenants/{tenant_id}/stt-allocations/bulk (L47) | Super Admin | Switch providers and models for one tenant in one save. Body: enabled (model_id to bool, up to 500) and providers (provider_id to bool, up to 50). At least one entry. All or nothing. |
| GET | /api/tenants/{tenant_id}/stt-providers (L55) | Super Admin | Every provider with the tenant's amount, the account total, the total given to tenants, what is left, and the tenant's models. |
| PUT | /api/tenants/{tenant_id}/stt-limits (L61) | Super Admin | Save the amount per provider for the tenant (1 to 50 providers, 0 to 1e12, two decimals). |
| PATCH | /api/tenants/{tenant_id}/stt-allocations/{allocation_id} (L69) | Super Admin | Switch one allocation on or off. |
| DELETE | /api/tenants/{tenant_id}/stt-allocations/{allocation_id} (L80) | Super Admin | Delete one allocation row of this tenant. Reply 204. |
| GET | /api/stt/models/{model_id}/tenants (L88) | Super Admin | Every tenant, with has_allocation, enabled and is_usable for this model. |
| POST | /api/stt/models/{model_id}/tenants/bulk (L94) | Super Admin | Give one model to several tenants or take it away (up to 500 tenants). All or nothing. |

Notes:
- The registry has no route to create a single model or single version. Models and versions are created only through POST /api/stt/providers/setup (stt/router.py L114 comment: "Every change to a version is saved through the one save call").
- The bulk route is declared before the {allocation_id} routes so that "bulk" is not read as an id (stt_allocations/router.py L46).

#### Data

Table sa_stt_providers (stt/models.py L25-70):
- Columns: id (uuid, default gen_random_uuid()), display_name (varchar 100), description, is_active (default false), sort_order (default 0), credential_name (varchar 100), encrypted_credentials (bytea), encryption_nonce (bytea), balance_unit, balance_value (numeric 18,2), amount_paid (numeric 18,2), amount_currency, balance_updated_at, created_at, updated_at.
- Unique index on lower(display_name): the name is the identity, case ignored (L35).
- Check: ciphertext and nonce are both null, or both set with a nonce of 12 bytes (L36-41).
- Checks: balance_unit in credits, minutes; balance_value and amount_paid at least 0; amount_currency in USD, INR, AED, BDT; the five balance columns are all null or all set (L42-52).

Table sa_stt_provider_versions (L73-96):
- Columns: id, provider_id (foreign key to sa_stt_providers.id, ON DELETE RESTRICT), version_code (varchar 50), display_name (varchar 100), description, sort_order, created_at, updated_at.
- version_code is unique across all providers. It must match the regex ^[a-z0-9][a-z0-9_-]{1,49}$. display_name is not blank. The version name is unique inside a provider, case ignored (L80-84).
- A version has no on or off switch.

Table sa_stt_models (L99-133):
- Columns: id, provider_id (foreign key, RESTRICT), version_id (foreign key to sa_stt_provider_versions.id, RESTRICT), model_code (varchar 150), display_name (varchar 150), description, is_active (default false), is_deprecated (default false), sort_order, created_at, updated_at.
- Unique (id, provider_id), so allocations can point at a model and its provider together (L110). Unique (provider_id, model_code), case sensitive (L112).
- The database does not check that the version belongs to the model's provider. Only code checks it (L123 comment, stt/setup.py L57-61).

Table sa_tenant_stt_provider_allocations (stt_allocations/models.py L55-86):
- Columns: id, tenant_id, provider_id (foreign key, RESTRICT), is_enabled (default false), balance_unit (nullable), balance_value (numeric 18,2, default 0), created_at, updated_at.
- Unique (tenant_id, provider_id). Checks: balance_value at least 0; balance_unit null or in credits, minutes; a null unit allows only a value of 0.
- The foreign key from tenant_id to tenants.id exists in the migration only (L61-62 comment).

Table sa_tenant_stt_allocations (L13-52):
- Columns: id, tenant_id, model_id (foreign key, RESTRICT), provider_id, is_enabled (default false), created_at, updated_at.
- Unique (tenant_id, model_id).
- Composite foreign key (model_id, provider_id) to sa_stt_models (id, provider_id): the row carries the model's own provider (L30-33).
- Composite foreign key (tenant_id, provider_id) to sa_tenant_stt_provider_allocations: a model allocation cannot exist without the tenant's provider row (L34-38).

Tables of the SaaS side read by raw SQL: tenants (id, name, status). Used in stt/service.py L565-572 and stt_allocations/service.py L54, L152, L313.

Placeholder model rule:
- If a provider ends a save with no model, the code makes one row in sa_stt_models with model_code "no model provided" under the first version of the save, or the first existing version, or the "no version provided" version (stt/setup.py L147-160; stt/schemas.py L19).
- The reason in the code: "so a tenant can still be given that provider".
- A real model added later does not remove the placeholder (test adding_a_real_model_later_keeps_the_placeholder).
- A provider saved with loose model names and no version typed gets a version named "no version provided". Its code is made from the provider name with the ending "-default" (stt/service.py L367-394).

Seed: migration g8d3e1b5c029 seeds nine providers, off, with no key and no model: OpenAI, Google, Deepgram, Cartesia, ElevenLabs, Inworld, Smallest AI, Soniox, Sarvam (L58-68). Sort order 10 to 90.

Migrations that shape these tables (alembic/versions): g8d3e1b5c029, h9e4f2c6d130, i1f5a3c7e842, j2a6b4d8f953 (versions), l4c8d6f0b175 (drop unused columns), m5d9e7a1c286 (balance), o7f1a9c3e408 (provider allocations).

#### Business rules

Save and key:
1. A save names an existing provider (provider_id) or a new one (provider_name), never both and never neither (stt/schemas.py L304-307).
2. A new provider name that already exists, ignoring case, gives 409 (stt/setup.py L87-91). Provider names are 1 to 100 characters, with spaces tidied.
3. A new provider needs an API key (422 "Enter the API key."). An existing provider keeps its key unless a new key is sent or remove_key is true. Sending both is refused (stt/setup.py L109-110; stt/schemas.py L328-329).
4. An API key has at least 8 characters after trimming, no whitespace inside, and at most 4096 characters. It is hidden when a request object is printed (stt/schemas.py L69, L284-292).
5. The key is encrypted with AES-256-GCM before storage, with the provider id as associated data. If the server has no valid master key, the call answers 503 "Key encryption is not configured on the server" (stt/service.py L302-305).
6. The first key of a provider switches it on. Replacing a key keeps the on or off state. Removing the key switches the provider off (stt/service.py L295-338).
7. No reply schema holds the key, the ciphertext or the nonce. A provider shows has_credential only.
8. A provider switches on only while it has a key (409 otherwise). Switching off is always allowed (stt/service.py L274-291).
9. Switching a provider off, or removing its key, also switches it off for every tenant. Tenant amounts and model rows stay. Switching it on again gives it to no tenant (stt/service.py L287-288; stt_allocations/providers.py L188-204).
10. A new provider, and an existing provider with no balance, needs a balance in the save: unit (credits or minutes), value, amount paid and currency (USD, INR, AED or BDT). Both numbers are 0 to 1,000,000,000,000 with two decimals at most. An existing provider with a balance keeps it when none is sent (stt/setup.py L99-105; stt/schemas.py L28-43).
11. Sending the same balance again changes nothing and writes no audit row (stt/service.py L177-178).
12. The balance value cannot be set below what tenants already hold. The save answers 409 (stt/service.py L179; stt_allocations/providers.py L119-127).
13. When the balance unit changes, the unit on every tenant provider row changes with it. The numbers stay (stt/service.py L189-190).
14. The balance is typed by hand. Nothing is deducted and nothing is checked with the provider (stt/models.py L139-140).

Versions and models:
15. A version code is 2 to 50 characters, lowercase letters, digits, hyphen and underscore, starting with a letter or digit. It is unique across all providers. A typed code already in use gives 409 (stt/schemas.py L21, L178-184; stt/service.py L367-382).
16. With no typed code, the code is the provider name slug plus the version name slug. A number suffix (-2, -3) is added if it is taken (stt/service.py L97-117).
17. A version name is unique inside its provider, ignoring case (409 otherwise).
18. A model code matches ^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,149}$. Its case is kept. It is unique inside its provider. A name the provider already has, under any version, is reported in "rejected" and not saved twice (stt/schemas.py L17; stt/setup.py L124-126).
19. New models are saved switched off, with display_name equal to model_code (stt/setup.py L31).
20. One save holds at most 50 loose models, 30 versions, 200 version changes and 200 model changes (stt/schemas.py L24-26).
21. A model change either deletes the model alone, or sets is_active or is_deprecated. A version change either deletes the version alone, or renames or recodes it. Changes that change nothing are refused at validation (stt/schemas.py L169-175, L251-257).
22. A deprecated model cannot be switched on (409). Switching off is always allowed. In one save the end state decides: the code applies deprecate first, then switch (stt/service.py L485-498; stt/setup.py L49-53).
23. A model cannot be deleted while any tenant allocation holds it (409). A version delete removes its models and is refused while any tenant allocation holds one of them (stt/service.py L421-438, L514-523).
24. A provider delete needs the exact provider name in confirm (422 otherwise) and is refused while any tenant allocation holds one of its models (409). It also removes the tenant provider rows of that provider (stt/service.py L586-635).
25. The save is one transaction. Any refusal rolls back everything. A database conflict gives 409 "That provider, version or model already exists. Nothing was saved" (stt/setup.py L162-167).

Access rule (stt/access.py L1-50):
26. A tenant can use a model now only when all are true: the allocation row exists and is enabled; the tenant's provider allocation is enabled; the model is active; the model is not deprecated; the provider is active; the provider has a stored key.
27. The rule is read at the moment of the call. Nothing is cached.
28. Switching a provider or a model off never edits allocation rows. The rule hides them, and they return when the switch is turned on again.
29. globally_available(model, provider) is the same rule without the tenant. ModelOut.is_globally_available uses it.
30. validate_stt_model_access answers 403 "This tenant may not use this speech to text model" and writes the audit action stt_access_denied. See open items: no route calls it.

Allocations:
31. A model can be given to a tenant only after the provider is given to that tenant. Otherwise 409 "is not enabled for this tenant. Enable the provider for the tenant first" (stt_allocations/providers.py L54-55; service.py L108-116).
32. Only a deprecated model cannot be newly given (409). Taking a model away is always allowed (stt_allocations/service.py L67-70).
33. Adding is idempotent: one row per tenant and model. Asking again returns the existing row (200) and writes no audit row (service.py L108-135).
34. A suspended tenant cannot be changed (409 "This tenant is switched off. Switch it on to change its models"). It can still be read (service.py L62-64). A missing tenant gives 404.
35. The tenant always comes from the URL, never from a body. The body models forbid extra fields.
36. An allocation id used through another tenant's URL gives 404 "Allocation not found" (service.py L94-104).
37. A provider can be switched on for a tenant only while it is on in Settings (409). Switching it off for a tenant keeps the amount. Switching it on again checks that the kept amount still fits (providers.py L130-163).
38. Strict pool: the provider balance_value is a fixed total. All tenants with the provider enabled together cannot hold more. A save over the limit gives 409 and says how much is left. The provider row is locked while the total is added up (providers.py L9-11, L103-116).
39. A provider with no balance in Settings cannot receive an amount above 0 (409). An amount of 0 always fits (providers.py L103-108).
40. An amount can be set only for a provider enabled for that tenant (409). A value that did not change writes no audit row (providers.py L166-185).
41. Bulk saves apply providers first, then models. An unknown provider or model gives 422 and cancels the whole save. Models already in the wanted state are skipped. One stt_alloc_bulk audit row is written when something changed (service.py L255-304).
42. Tenant rows are locked in sorted id order, so two overlapping changes cannot deadlock (service.py L51-59).
43. AllocationOut.is_usable is true only when the full access rule (rule 26) is true for that model.

#### Audit actions written

Registry: stt_provider_created, stt_model_created, stt_balance_updated, stt_provider_updated, stt_provider_enabled, stt_provider_disabled, stt_cred_set, stt_cred_replaced, stt_cred_removed, stt_version_created, stt_version_updated, stt_version_deleted, stt_model_updated, stt_model_enabled, stt_model_disabled, stt_model_deprecated, stt_model_undeprecated, stt_model_deleted, stt_provider_deleted, stt_access_denied.

Allocations: stt_alloc_created, stt_alloc_enabled, stt_alloc_disabled, stt_alloc_deleted, stt_alloc_bulk, stt_palloc_enabled, stt_palloc_disabled, stt_palloc_limit, stt_palloc_unit.

Facts about the rows:
- Entity types used: stt_provider, stt_model, stt_version, stt_allocation, stt_provider_allocation.
- Rows are written with write_audit (app/core/audit.py L104) in the same transaction as the change. A rollback drops them.
- Audit text never holds the key. audit.py also blocks detail keys with names such as password, secret, api_key, credential, encrypted, nonce and bearer (L30-31, L64-66).
- stt_palloc_disabled is also written for every tenant when the provider is switched off in Settings, with a cause text in details (providers.py L197).
- audit.py category_for groups these actions: names ending _access_denied are "access"; _palloc_limit, _palloc_unit and _balance_updated are "tokens"; other _palloc_ and _alloc_ names are "allocation"; _cred_ is "key"; _model_ is "model"; _provider_ and _version_ are "provider" (L43-61).

#### Settings used

- LLM_KEY_ENCRYPTION_KEY (setting llm_key_encryption_key, app/core/config.py L55): the master key for the provider API key. It is the same key the LLM keys use (stt/service.py L10-12).
- The Super Admin sign-in settings used by the guard: setting access_token_expire_minutes and the JWT signing settings (app/core/security.py). Exact names beyond access_token_expire_minutes [TO CONFIRM].
- No other setting is read by these modules.

#### Tests

Test base (tests/conftest.py L1-12): a throwaway PostgreSQL through the pgserver package, with the real migrations. SQLite is not usable. Run from backend/ with python -m pytest tests -q.

| File | Test functions | Covers |
|---|---|---|
| tests/test_stt_access.py | 36 | The access rule one condition at a time, no cache, 403 plus audit on refusal, idempotent add, concurrent adds and bulks, tenant from the URL only, 404 cases, deprecated model, suspended tenant, switches never edit allocation rows, bulk behaviour, audit without secrets, foreign keys |
| tests/test_stt_credentials.py | 16 | Key stored encrypted and never shown, no outbound call, replace and remove key, provider on or off with a key, bad keys, missing master key, audit once |
| tests/test_stt_frontend_contract.py | 10 | Compares frontend/app/components/settings/stt-api.ts and stt-view.ts with the real schemas and routes |
| tests/test_stt_model_based.py | 1 (6 seeds of 110 steps each) | Random API call sequences, checked after every step against a plain-Python copy of the rules |
| tests/test_stt_models.py | 13 | Save as typed and off, switch, deprecate, update, delete, delete impact, list filters |
| tests/test_stt_provider_allocations.py | 36 | Provider step, strict pool, switch off for all tenants, unit rename, limits save, database refusal of a model without its provider row |
| tests/test_stt_save_changes.py | 21 | Edit-form save: switch, deprecate, delete, placeholder, atomic rollback, remove_key, bad shapes, limits |
| tests/test_stt_schema_and_routes.py | 24 | Migrations, constraints, one migration chain, audit check list, every route refuses a missing or bad token, no reply field for a credential |
| tests/test_stt_setup.py | 27 | The save: new and existing provider, placeholder, first key, name rules, duplicates, all or nothing, audit without secrets |
| tests/test_stt_versions.py | 40 | Provider, version and model structure, version codes, rename, recode, delete, default version, constraints |

Total by grep: 224 test functions. No pass or fail result is stated: nothing was run.

#### Open items

- [TO CONFIRM] validate_stt_model_access and is_stt_model_allowed (stt/access.py L58, L62) have no caller in app/. Only tests call them. So stt_access_denied is never written by any route here. Who enforces access at runtime is not in this repo.
- [TO CONFIRM] No code in these modules decrypts the key or calls a provider. The docstring says the platform that calls the provider decrypts it (stt/service.py L10-11). That platform is not in this repo.
- RISK: the database does not enforce that a model's version belongs to the model's provider. Only code does (stt/models.py L123, stt/setup.py L57-61).
- RISK: the placeholder "no model provided" is a real row in sa_stt_models that a tenant can be given. Whether it is ever switched on in practice is [TO CONFIRM] (stt/setup.py L147-160).
- RISK: the balance and the "left" figure are typed numbers and a computed difference. No usage is metered or deducted (stt/models.py L139-140).
- [TO CONFIRM] Stale docstring: ProviderUpdate says "provider_code never changes", but no provider_code column exists after j2a6b4d8f953 (stt/schemas.py L47).
- [TO CONFIRM] Stale docstring: stt_allocations/service.py L10 lists "invalid, access_denied or never checked" models as not grantable. The code checks only is_deprecated (L67-70).
- [TO CONFIRM] Cosmetic: write_audit arguments are mis-indented inside the delete loop of delete_provider (stt/service.py L607-610). Behaviour is not affected.
- [TO CONFIRM] Whether the nine seeded providers exist in a given database depends on migration state, which was not inspected.
- [TO CONFIRM] The exact current action list in the sa_audit_log CHECK constraint. Migrations m5d9e7a1c286 and o7f1a9c3e408 extend it, and a later audit migration may have changed it. The test the_audit_check_knows_every_stt_action_and_matches_the_model covers it.
- [TO CONFIRM] The shared LLM delete dialog still carries a provider code field (test the_delete_dialog_adapter_fills_the_provider_code_the_shared_dialog_still_has).

### 5.11 Text to speech (TTS): registry and tenant allocations

Code: app/modules/tts and app/modules/tts_allocations. Tests: the test_tts files in tests/. Paths are relative to backend/.

#### Purpose

- TTS is the same design as 5.10. Read 5.10 for the purpose, data, rules and audit behaviour.
- Check done: all 11 non-test files (tts and tts_allocations) were compared with their STT files after swapping the words stt, Stt, STT, "speech to text" and "text to speech" to one token. The diff was empty for every file. The TTS code is a pure rename of the STT code.
- It is a separate set of tables, routes and audit actions. TTS and STT never read or write each other's rows (test file tests/test_tts_isolation.py).

#### Status

- Built: 17 registry routes, 9 allocation routes, the same access rule and strict pool as STT, and 223 test functions in 11 files.
- Nothing was run for this document. No test result and no migration state is stated.

#### API routes

All routes use the guard require_super_admin, as in 5.10. Same shapes, same line numbers in the router files, with these name changes:

| Item | STT | TTS |
|---|---|---|
| Registry prefix | /api/stt | /api/tts (app/api/router.py L32) |
| Allocation paths | /api/tenants/{tenant_id}/stt-allocations, stt-providers, stt-limits | /api/tenants/{tenant_id}/tts-allocations, tts-providers, tts-limits |
| Model to tenants paths | /api/stt/models/{model_id}/tenants and /tenants/bulk | /api/tts/models/{model_id}/tenants and /tenants/bulk |
| Router tags | stt registry, stt allocations | tts registry, tts allocations |
| Route count | 17 registry, 9 allocation | 17 registry, 9 allocation |

The router files have the same line numbers as STT: tts/router.py L34, 45, 50, 55, 62, 70, 76, 82, 95, 108, 114, 121, 132, 137, 144, 151, 159 and tts_allocations/router.py L26, 31, 47, 55, 61, 69, 80, 88, 94.

#### Data

Same columns, constraints and rules. Only the names change:
- Tables: sa_tts_providers, sa_tts_provider_versions, sa_tts_models, sa_tenant_tts_provider_allocations, sa_tenant_tts_allocations.
- Constraint and index names carry tts in place of stt (for example uq_sa_tts_providers_name, ck_sa_tts_providers_cred_pair, uq_sa_tts_models_provider_code, fk_sa_tenant_tts_allocations_model_provider).
- Classes: TtsProvider, TtsProviderVersion, TtsModel, TenantTtsAllocation, TenantTtsProviderAllocation.
- Placeholder model_code is the same text "no model provided". The default version name is the same "no version provided".
- Migrations: k3b7c5e9a064 (registry), then l4c8d6f0b175, m5d9e7a1c286 and o7f1a9c3e408, which handle both kinds. TTS has no migrations of its own for versions, because k3b7c5e9a064 already creates sa_tts_provider_versions (down-migration drops it, L220-223).
- Seed: k3b7c5e9a064 seeds the same nine provider names with the same sort orders (L70-73). The STT seed also had a provider code, which was later dropped. Whether the TTS table ever had a provider_code column is [TO CONFIRM], because k3b7c5e9a064 was read only in part.

#### Business rules

The rules are the same as rules 1 to 43 in 5.10. The differences:
1. Access rule SQL uses sa_tenant_tts_allocations, sa_tts_models, sa_tts_providers and sa_tenant_tts_provider_allocations (tts/access.py L40-50).
2. The 403 message reads "This tenant may not use this text to speech model" (tts/access.py L72). The STT message reads "speech to text".
3. The provider API key uses the same encrypt_secret and the same setting. A TTS key and an STT key are stored apart (test a_tts_key_and_an_stt_key_are_stored_apart).
4. No functional difference exists in limits, patterns, defaults or status values.

#### Audit actions written

Same set as 5.10 with the prefix tts_ in place of stt_: tts_provider_created, tts_model_created, tts_balance_updated, tts_provider_updated, tts_provider_enabled, tts_provider_disabled, tts_cred_set, tts_cred_replaced, tts_cred_removed, tts_version_created, tts_version_updated, tts_version_deleted, tts_model_updated, tts_model_enabled, tts_model_disabled, tts_model_deprecated, tts_model_undeprecated, tts_model_deleted, tts_provider_deleted, tts_access_denied, tts_alloc_created, tts_alloc_enabled, tts_alloc_disabled, tts_alloc_deleted, tts_alloc_bulk, tts_palloc_enabled, tts_palloc_disabled, tts_palloc_limit, tts_palloc_unit.

Entity types: tts_provider, tts_model, tts_version, tts_allocation, tts_provider_allocation. Test tts_changes_write_tts_audit_actions_only covers the separation.

#### Settings used

Same as 5.10: LLM_KEY_ENCRYPTION_KEY (setting llm_key_encryption_key) and the Super Admin sign-in settings.

#### Tests

Same structure as 5.10. Test code is identical after the word swap, except as listed.

| File | Test functions | Difference from the STT file |
|---|---|---|
| tests/test_tts_access.py | 36 | None |
| tests/test_tts_credentials.py | 16 | None |
| tests/test_tts_frontend_contract.py | 10 | Reads frontend/app/components/settings/tts-api.ts and tts-view.ts |
| tests/test_tts_model_based.py | 1 (6 seeds) | None |
| tests/test_tts_models.py | 13 | None |
| tests/test_tts_provider_allocations.py | 36 | One line (L512): it checks that the table sa_tenant_stt_provider_allocations is empty. The STT test checks the TTS table |
| tests/test_tts_save_changes.py | 21 | None |
| tests/test_tts_schema_and_routes.py | 18 | Six fewer tests than STT. Two are the STT backfill tests (the_migration_gives_existing_models_a_version_and_drops_the_provider_code and a_long_provider_code_still_gets_a_valid_default_version_code) and are absent here. The migration chain constants also differ. The audit-row test inserts rows of three kinds (tts, stt, llm) |
| tests/test_tts_setup.py | 27 | None |
| tests/test_tts_versions.py | 40 | None |
| tests/test_tts_isolation.py | 5 | TTS only: same provider name and version code in STT and TTS, models not interchangeable, TTS changes write tts audit actions only, deleting a TTS provider leaves the same-named STT provider, keys stored apart |

Total by grep: 223 test functions. The schema file has 18 tests against 24 for STT, a gap of six. Only two of the six are named above as absent. The other four missing tests were not identified [TO CONFIRM].

#### Open items

- [TO CONFIRM] validate_tts_model_access and is_tts_model_allowed (tts/access.py L58, L62) have no caller in app/. So tts_access_denied is never written by any route here. Same finding as STT.
- [TO CONFIRM] Stale docstrings copied from STT: "provider_code never changes" (tts/schemas.py L47) and "invalid, access_denied or never checked" (tts_allocations/service.py L10).
- [TO CONFIRM] Copy residue: the STT product example "GPT-4o Transcribe" (and the slug gpt-4o-transcribe) stays in TTS docstrings (tts/models.py L74, tts/service.py L3 and L98).
- [TO CONFIRM] Cosmetic mis-indentation of write_audit arguments in delete_provider (tts/service.py L607-610).
- RISK: same placeholder, balance and version-provider risks as 5.10.
- [TO CONFIRM] Whether the TTS table ever had a provider_code column (see Data).

### 5.12 Telephony carriers (credentials)

#### Purpose
Super Admin manages the phone number carriers (Twilio, Vobiz, AVOXI, Telnyx) and their credentials. Code docstring (app/modules/telephony/models.py): "One phone number carrier (Twilio, Vobiz, AVOXI, Telnyx) and its encrypted credentials. Owned by the Super Admin backend." The list is platform-wide. There is no per-tenant carrier choice in this module. The module makes no network call to any carrier. Credentials are saved exactly as typed.

#### Status
Built and covered by 37 test functions: 9 routes, encrypted credential storage, per-carrier concurrent calls total, audit rows. Not built in this repo: the tenant app side that reads the credentials and holds calls to the limit [TO CONFIRM]. The frontend mirror of the field list is outside this section.

#### API routes
Mounted at /api/telephony (app/main.py include_router prefix /api, app/api/router.py prefix /telephony). Every route uses require_super_admin (Bearer token, 401 without it).

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/telephony/providers | Super Admin | Lists all carriers ordered by sort_order, then display_name. Reply has field names set and missing, never values. |
| POST | /api/telephony/providers | Super Admin | Adds back a carrier row that was deleted. Body: provider_key, display_name, sort_order. 409 if the key exists. Row starts off with no credentials. |
| GET | /api/telephony/providers/{provider_id} | Super Admin | Returns one carrier. 404 "Provider not found". |
| PATCH | /api/telephony/providers/{provider_id} | Super Admin | Changes display_name and or sort_order only. 400 if body empty. 409 if another carrier has the same name (case-insensitive). |
| PATCH | /api/telephony/providers/{provider_id}/status | Super Admin | Body {is_active}. Switches a carrier on or off. On needs every required field set, else 409. |
| DELETE | /api/telephony/providers/{provider_id}?confirm= | Super Admin | Hard deletes the row. 409 while active. 400 unless confirm equals the display name. Returns 204. |
| GET | /api/telephony/providers/{provider_id}/credentials | Super Admin | Returns the saved field values, decrypted, for the Edit credentials form. Only route that returns values. Sends Cache-Control no-store and Pragma no-cache. Audited. |
| PUT | /api/telephony/providers/{provider_id}/credentials | Super Admin | Saves field values (merged with stored ones), credential_label and or concurrent_calls. Reply never holds a value. Sends no-store headers. |
| DELETE | /api/telephony/providers/{provider_id}/credentials | Super Admin | Deletes every stored field and the label. Switches the carrier off if it was on. |

Route lines: app/modules/telephony/router.py lines 21, 26, 34, 39, 46, 54, 67, 77, 90.

#### Data
Table sa_telephony_providers (model app/modules/telephony/models.py, migration n2b6d4f8a913, concurrent_calls added by l2c8e4a0f957).

| Column | Type and rule |
|---|---|
| id | uuid primary key, default gen_random_uuid() |
| provider_key | String(20), not null, unique (uq_sa_telephony_providers_provider_key), CHECK IN ('twilio','vobiz','avoxi','telnyx') (ck_sa_telephony_providers_key) |
| display_name | String(100), not null |
| is_active | boolean, not null, default false |
| sort_order | integer, not null, default 0 |
| credential_label | String(100), null. Free note, never a credential. |
| concurrent_calls | integer, not null, default 3, CHECK >= 1 (ck_sa_telephony_providers_concurrent_calls). Not a secret. |
| encrypted_credentials | LargeBinary, null. One AES-256-GCM blob holding one JSON object of all fields of the carrier. |
| encryption_nonce | LargeBinary, null. CHECK ck_sa_telephony_providers_cred_pair: both null, or both set with nonce length 12 bytes. |
| created_at, updated_at | timestamptz, default now() |

- Seed rows from migration n2b6d4f8a913: twilio "Twilio" sort 10, vobiz "Vobiz" 20, avoxi "AVOXI" 30, telnyx "Telnyx" 40. All off, no credentials. Concurrent calls 3 from the column default.
- Tables that point here: phone_numbers.provider_id (FK, ON DELETE SET NULL, migration p4d8f6b2a135) and sa_tenant_concurrent_calls.telephony_provider_id (FK, ON DELETE CASCADE, migration q5e9a7c3b246).

#### Business rules
1. The supported carriers are exactly: twilio, vobiz, avoxi, telnyx. The database refuses any other provider_key. POST /providers refuses any other key with a message that names the supported ones.
2. Fields per carrier (app/modules/telephony/schemas.py PROVIDER_FIELD_SPECS, order = order on the form). R = required to switch the carrier on.

| Carrier | Fields |
|---|---|
| twilio | account_sid (R), auth_token (R), sip_trunk_sid |
| vobiz | auth_id (R), auth_token (R), trunk_group_id |
| avoxi | api_token (R), contact_name (R), base_url |
| telnyx | api_key (R), connection_id, messaging_profile_id |

3. Secret fields. The backend does not mark fields as secret: it encrypts all fields of a carrier together and returns all of them on the reveal route. The screen marks these as secret (frontend app/components/settings/telephony-api.ts TELEPHONY_FIELD_SPECS): twilio auth_token; vobiz auth_token; avoxi api_token; telnyx api_key. All other fields are marked not secret there.
4. A PUT with a field name the carrier does not have is refused with 422 and nothing is saved.
5. Each field value is stripped. It cannot be empty. It can be at most 4096 characters. A request holds at most 20 fields.
6. PUT credentials merges: only the keys sent change. Stored keys not sent stay.
7. A PUT must send at least one field or concurrent_calls, else it is refused.
8. credential_label is at most 100 characters. It is stripped. An empty label is stored as null.
9. Encryption: AES-256-GCM, key from setting TELEPHONY_ENCRYPTION_KEY (base64 of exactly 32 bytes), separate from LLM_KEY_ENCRYPTION_KEY. Associated data is the carrier row id. A new 12-byte nonce per encryption. No key versioning.
10. If TELEPHONY_ENCRYPTION_KEY is not set, a save of fields answers 503 "Telephony credential encryption is not configured on the server (TELEPHONY_ENCRYPTION_KEY)".
11. A carrier can be switched on only when every required field is set. Otherwise 409 "Set <required fields> first. A carrier can only be switched on once every required field is set". Switching off is always allowed. Switching to the same state writes no audit row.
12. The first PUT that makes a carrier ready (every required field set) switches it on by itself and writes telephony_provider_enabled.
13. DELETE credentials clears encrypted_credentials, encryption_nonce and credential_label, and switches the carrier off if it was on. concurrent_calls stays. If nothing is stored, nothing changes and no audit row is written.
14. DELETE provider is refused (409) while the carrier is active. The confirm text must equal the display name (trim and ignore case), else 400. Amounts given to tenants on that carrier are removed by the database (cascade). Phone numbers keep their row and lose only provider_id.
15. concurrent_calls: whole number, 1 to 2,147,483,647, strict type (a string, a decimal or true is refused). Default 3. No product upper limit.
16. A carrier total cannot be set below what tenants already hold on it. 409 "Tenants already hold N of this carrier's concurrent calls. Set at least N, or lower their amounts in Tenant Telephony first".
17. The reveal route returns only the fields of that carrier that are set. It writes the audit row only when at least one field is returned. The audit row holds field names, never values.
18. display_name is stored with single spaces. It is unique ignoring case. sort_order is 0 to 100000. provider_key never changes.
19. Every change and its audit row are written in one database transaction. Changing routes lock the carrier row (SELECT FOR UPDATE).
20. A list reply (ProviderOut) holds: id, provider_key, display_name, is_active, sort_order, credential_label, concurrent_calls, configured_fields, missing_fields, created_at, updated_at. It never holds a value, ciphertext or nonce.

#### Audit actions written
Entity type telephony_provider, entity id is the carrier id. No value or key is written.

| Action | Written when |
|---|---|
| telephony_provider_created | POST /providers |
| telephony_provider_updated | PATCH provider, and PUT credentials when concurrent_calls changed |
| telephony_provider_enabled | Status on, or first save that makes the carrier ready |
| telephony_provider_disabled | Status off, or DELETE credentials on an active carrier |
| telephony_provider_deleted | DELETE provider |
| telephony_cred_set | PUT credentials with fields |
| telephony_cred_removed | DELETE credentials that held a value |
| telephony_cred_viewed | GET credentials that returned at least one field |

Actions are allowed by the sa_audit_log CHECK through migrations n2b6d4f8a913 (7 actions) and m3d9f5b1c068 (telephony_cred_viewed).

#### Settings used
- TELEPHONY_ENCRYPTION_KEY (carrier credentials)
- Not used by this module: LLM_KEY_ENCRYPTION_KEY

#### Tests
File tests/test_telephony_providers.py: 37 test functions (some are parametrized and run more cases). Covers: four carriers seeded off with no credentials; default 3 and any whole number from 1; wrong numbers refused (0, negatives, decimal, string, empty, true, above integer cap); database refuses 0; audit of a changed number; reveal route (no-store, own fields only, audited without values, no audit when empty, 404, 401, wrong key shows nothing); encrypted save and automatic switch on; partial merge; unknown field 422; bad field shapes; missing encryption key; telephony key is separate from the LLM key; no reply holds a value; label handling; remove credentials switches off; switch on and off rules; update, name clash, delete confirm, add back a deleted carrier. Also tests/test_audit_coverage.py maps each route to its audit actions (file outside this module's own test list). No test was run for this document.

#### Open items
- [TO CONFIRM] Migration alembic/versions/n2b6d4f8a913_sa_telephony_providers.py lines 21 to 22 say the same key as LLM providers (LLM_KEY_ENCRYPTION_KEY). The code uses TELEPHONY_ENCRYPTION_KEY (app/core/crypto.py lines 57 to 58). The migration text is stale.
- [TO CONFIRM] app/modules/telephony/models.py lines 20 to 21 say no route sends a field value back. GET credentials does (router.py line 67). The router comment (router.py line 57) states the exception. The models text is stale.
- [TO CONFIRM] app/modules/telephony/service.py lines 8 to 9: the docstring sentence about the key has a broken fragment ("... TELEPHONY_ENCRYPTION_KEY, keys)"). Text defect only.
- [TO CONFIRM] app/modules/telephony/service.py line 86: provider_out takes a db argument it does not use.
- [TO CONFIRM] PROVIDER_FIELD_SPECS must match the tenant app adapters (schemas.py docstring). The tenant app code is not in this repo, so the match is not proven.
- [TO CONFIRM] The tenant app reads these credentials and holds calls to concurrent_calls (stated in migration l2c8e4a0f957 and in config.py comment). Not provable from this repo.
- [TO CONFIRM] Audit category of the telephony actions. app/core/audit.py category_for (line 43) gives "key" to telephony_cred_ actions (name has "_cred_") and "provider" to telephony_provider_ actions (name has "_provider_"). Migration m3d9f5b1c068 text says telephony actions are filed under "other". The database function sa_audit_category() was not read here.
- RISK: app/modules/telephony/service.py lines 64 to 77 (_decoded_fields) return an empty dict when decryption fails (key not set, wrong key, bad data). Then service.py lines 187 to 190 in set_credentials start from that empty dict, merge only the new fields and encrypt again. Fields saved before are lost without an error. Test test_a_wrong_telephony_key_makes_saved_credentials_read_as_not_set covers the read side only.
- RISK: GET credentials returns carrier secrets in plain text to the browser by design. Controls in code: Super Admin only, audited each time, no-store headers. No rate limit found in this module.

### 5.13 Tenant Telephony (concurrent calls pool)

#### Purpose
Super Admin sets how many calls a tenant may run at once on each telephony carrier. Code docstring (models.py): "How many calls one tenant may run at once on one telephony carrier ... The amounts of all tenants on a carrier never add up to more than the carrier's total, sa_telephony_providers.concurrent_calls." The tenant is taken from the URL, never from the body.

#### Status
Built and covered by 22 test functions: 2 routes, a pool check that holds under two saves at the same time, audit rows. Not built in this repo: the tenant app side that holds calls to the amounts [TO CONFIRM].

#### API routes
Mounted under /api/tenants (app/api/router.py prefix /tenants). Both use require_super_admin.

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/tenants/{tenant_id}/concurrent-calls | Super Admin | Returns every carrier with its pool, this tenant's amount, the amount other tenants hold, the most this tenant can get, and the tenant's phone numbers on that carrier. 404 "Tenant not found". |
| PUT | /api/tenants/{tenant_id}/concurrent-calls | Super Admin | Body {allocations: [{provider_id, concurrent_calls}]}. Saves the listed carriers in one transaction, all or none. Returns the same shape as GET. |

Route lines: app/modules/tenant_telephony/router.py lines 15 and 20.

#### Data
Table sa_tenant_concurrent_calls (model app/modules/tenant_telephony/models.py, migration q5e9a7c3b246).

| Column | Rule |
|---|---|
| id | uuid primary key |
| tenant_id | uuid, not null, FK tenants.id ON DELETE RESTRICT |
| telephony_provider_id | uuid, not null, FK sa_telephony_providers.id ON DELETE CASCADE |
| concurrent_calls | integer, not null, default 0, CHECK >= 0 |
| created_at, updated_at | timestamptz, default now() |

- Unique (tenant_id, telephony_provider_id): one row per tenant and carrier. Index on telephony_provider_id.
- The FKs exist in the migration only, not in the model.
- Read only by this module: sa_telephony_providers, tenants (status), phone_numbers (numbers shown).

#### Business rules
1. The pool of a carrier is sa_telephony_providers.concurrent_calls (default 3, minimum 1).
2. The amounts of all tenants on one carrier never add up to more than the pool. The check is in the save code, not the database.
3. A tenant with no row has 0 on that carrier.
4. An amount is a whole number from 0 to 2,147,483,647. Strict type: string, decimal, true and null are refused. 0 is allowed and is stored.
5. max_allowed in the reply equals pool minus what other tenants hold, never below 0.
6. A save is allowed only while the tenant status is "active". Otherwise 409 "Concurrent calls can only be changed while the tenant is Active". Tenant status values in the schema are onboarding, active, suspended (app/modules/tenants/schemas.py line 8).
7. A save with an amount above the room is refused with 409 and nothing is saved. The message names the carrier, its total, what others hold and the most this tenant can get.
8. A tenant can keep or lower its own amount when the pool is full.
9. A request holds 1 to 50 allocations. Each carrier appears once. Unknown fields are refused. An unknown provider_id answers 404 "Telephony provider not found".
10. All listed carriers are saved, or none. A carrier not listed keeps its amount.
11. A save locks the tenant row and then the carrier rows in id order, so two saves at the same time cannot exceed the pool and cannot wait on each other in a circle.
12. An unchanged amount on an existing row writes no row change and no audit row. The first save of a carrier writes an audit row even when the amount is 0.
13. Numbers shown per carrier come from phone_numbers: linked by provider_id, or by provider key text when provider_id is null. Rows with deleted_at set are left out.
14. The carrier total cannot be lowered below the sum given to tenants (rule is in 5.12, rule 16).
15. Deleting a carrier removes the amounts given on it. A tenant that has an amount row cannot be deleted (RESTRICT).
16. GET lists all carriers, active or not.

#### Audit actions written
- telephony_alloc_changed: one row per changed carrier. Entity type telephony_provider, entity id the carrier id, tenant_id set. Old and new text "<carrier name>: <n>" (old is "<carrier name>: not set" for a first save). Details hold provider name, old and new amount, and the pool. Allowed by migration q5e9a7c3b246. app/core/audit.py category_for files it under "allocation".

#### Settings used
- None specific to this module.

#### Tests
File tests/test_tenant_telephony.py: 22 test functions (some parametrized). Covers: new tenant shows four carriers with 0 given and the pool; unknown tenant 404; numbers by provider_id or key and deleted numbers hidden; create row and audit; update same row and no audit when unchanged; 0 stored; several carriers in one save; sum never exceeds pool; keep or lower amount at full pool; one refused carrier stops the whole save; pool of 1; lowering carrier total below held amounts refused; only an active tenant can be changed (onboarding and suspended refused); wrong numbers refused; bad request shapes; 401 without sign-in; audit category allocation; one row per pair and no negative number; carrier delete cascades and tenant with amounts cannot be deleted; two saves at the same time cannot go over the pool; migration adds exactly the action the model lists; downgrade keeps audit rows and upgrade works again. No test was run for this document.

#### Open items
- [TO CONFIRM] The tenant app reads sa_tenant_concurrent_calls and holds calls to each amount. Migration q5e9a7c3b246 says it "must read this table". Not provable from this repo.
- [TO CONFIRM] app/modules/tenant_telephony/service.py lines 96 to 131: the save does not check that the carrier is active. An amount can be given on an inactive carrier. No rule in the code or docstring says whether this is intended.
- [TO CONFIRM] A tenant that becomes suspended keeps its saved amounts. No code in this module releases them to the pool.

### 5.14 Phone numbers (cross-tenant read-only view)

#### Purpose
Super Admin sees the phone numbers of every tenant in one list. Code docstring (service.py): "Phone numbers across every tenant, as the Super Admin sees them - read only." The table phone_numbers belongs to the tenant app. This module never writes to it and writes no audit row.

#### Status
Built and covered by 8 test functions: 1 route. No write route exists. Buying numbers happens in the tenant app (outside this repo).

#### API routes
Mounted at /api/phone-numbers (app/api/router.py prefix /phone-numbers). Uses require_super_admin.

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/phone-numbers | Super Admin | Lists numbers newest first. Query tenant_id (optional) filters to one tenant. Query include_deleted (default false) adds numbers in a tenant's Telephony recycle bin. |

Route line: app/modules/phone_numbers/router.py line 15. Reply fields (schemas.py PhoneNumberOut): id, tenant_id, tenant_name, number, label, enabled, deleted_at, provider, provider_label, provider_ref, purchased_at, purchase_monthly_fee, purchase_currency, created_at.

#### Data
Reads phone_numbers joined to tenants (name) and, with LEFT JOIN on provider key, to sa_telephony_providers (display name). Columns of phone_numbers, from migrations:
- d8f2a4c1e930: id, number (unique), label, agent_id, enabled (default true), livekit_inbound_trunk_id, livekit_dispatch_rule_id, created_at, updated_at.
- e4b7f2c9a105: call_type (default inbound).
- d3a9c5e7b214: provider (text, null means added by hand or older than the column).
- 6641fc7290ca: tenant_id (the migration lists phone_numbers among tenant tables).
- a8d2f6c4e193: deleted_at (Telephony recycle bin).
- o3c7e5a9f024: provider_ref (carrier's own id, null for Vobiz), purchased_at (null for a number added by hand), purchase_monthly_fee numeric(10,2) (price shown in the search result at purchase time, "Informational only"), purchase_currency (3 letters).
- p4d8f6b2a135: provider_id (FK to sa_telephony_providers.id, ON DELETE SET NULL, indexed). Existing rows were linked by matching provider text to provider_key.

#### Business rules
1. The route never changes phone_numbers, tenants or sa_telephony_providers.
2. By default numbers with deleted_at set are not listed.
3. include_deleted=true lists them too.
4. tenant_id filters to one tenant. A tenant with no numbers gives an empty list.
5. A number added by hand has no provider, provider_label, provider_ref, purchased_at, fee or currency (all null).
6. provider_label is the display name of the carrier row with the same provider key. If that carrier row was deleted, provider_label is null (derived from the join, not covered by a test).
7. Order is created_at descending. No limit and no pagination.

#### Audit actions written
- None. The service docstring states nothing here is a write.

#### Settings used
- None.

#### Tests
File tests/test_phone_numbers.py: 8 test functions. Covers: list across tenants with tenant name; bought number shows carrier, reference, price, currency and timestamp; carrier label comes from the telephony registry; hand-added number has no carrier fields; deleted number hidden unless asked; filter by tenant; empty list; 401 without sign-in. No test was run for this document.

#### Open items
- [TO CONFIRM] app/modules/phone_numbers/service.py line 21 joins the carrier label on provider key text. The tenant telephony module joins on provider_id or key. Reason for the difference is not stated.
- [TO CONFIRM] Exact definition of phone_numbers.tenant_id (type, FK, nullable). This section read only the migration that lists the table (6641fc7290ca).
- RISK: the list has no limit and no pagination (app/modules/phone_numbers/service.py lines 25 to 33). Size of the table is not known.
- [TO CONFIRM] The purchase flow that fills provider, provider_ref and the price lives in the tenant app (named in migration o3c7e5a9f024). Not in this repo.

### 5.15 Support tickets

#### Purpose
Super Admin lists, reads, answers and updates support tickets raised by tenant admins in the Hi and Hello admin app. Router comment: "Super Admin only. Tickets are raised by tenant admins in the Hi and Hello app, so there is no create route here." Both apps use the same tables. Internal remarks are kept apart in the Super Admin table sa_support_tickets and the tenant never sees them.

#### Status
Built and covered by 36 test functions: 5 routes, S3 download links, status history, remarks, audit rows. Not built: encryption of chat text and file keys (plain text today), tenant assignment (column exists, no code uses it), notifications.

#### API routes
Mounted at /api/support (app/api/router.py prefix /support). Every route uses require_super_admin. The ticket id in the path must match ^HH-[0-9]{4,}$ (example HH-0023). A malformed or unknown id, or a ticket with deleted_at set, answers 404 "Ticket not found".

| Method | Path | Who may call | What it does |
|---|---|---|---|
| GET | /api/support/tickets | Super Admin | Lists tickets of all tenants, newest first, at most 1000. Query tenant_id filters to one tenant. No chat text and no links in the list. |
| GET | /api/support/tickets/{ticket_id} | Super Admin | Returns the ticket with description, files with 15 minute download links, chat, remarks and status history. |
| PATCH | /api/support/tickets/{ticket_id} | Super Admin | Body {status, priority}, at least one. Sets status and or priority. |
| POST | /api/support/tickets/{ticket_id}/chat | Super Admin | Body {text}, 1 to 4000 characters. Adds a reply from support. |
| POST | /api/support/tickets/{ticket_id}/remarks | Super Admin | Body {text}, 1 to 2000 characters. Adds an internal remark. |

Route lines: app/modules/support/router.py lines 17, 26, 32, 39, 46. All change routes return the full ticket detail. Unknown body fields are refused.

#### Data
Tables owned by the tenant app, read and written here with SQL (not mapped as models). Columns from migrations d7a3b9e5c120, t3a9c1e5b742 and y9f5b1d3e847.

| Table | Key columns used here |
|---|---|
| support_tickets | id, number (identity from 1001, unique), subject, description, client, category, priority, status, reported_by, created_at, updated_at, resolved_at, deleted_at, last_message_at, tenant_id. Unique (id, tenant_id). Trigger sets updated_at on every update. CHECK on category (bug, billing, feature-request, agent-quality, general), priority (low, medium, high, urgent), status (open, in-progress, waiting-on-client, resolved, closed). |
| support_ticket_comments | ticket_id, tenant_id, author, body, is_internal_note, sender_type (tenant or support, CHECK), created_at. Composite FK (ticket_id, tenant_id) to the ticket, ON DELETE CASCADE. Trigger: a comment that is not an internal note sets support_tickets.last_message_at. |
| support_ticket_attachments | ticket_id, tenant_id, filename, content_type, size_bytes, storage_key, created_at. Composite FK to the ticket, CASCADE. |
| support_ticket_events | ticket_id, tenant_id, actor, actor_type (tenant or support, CHECK), kind, from_value, to_value, created_at. Composite FK to the ticket, CASCADE. |

Table owned by this app: sa_support_tickets (model app/modules/support/models.py class SupportTicketOverlay, migration u4b0d2f6c853), one row per ticket, created on the first action.

| Column | Rule |
|---|---|
| support_ticket_id | uuid primary key |
| tenant_id | uuid, not null. FK (support_ticket_id, tenant_id) to support_tickets (id, tenant_id), ON DELETE RESTRICT, in the migration only |
| remarks | text, null. Internal notes |
| sa_assigned_to | String(320), null. No code reads or writes it |
| first_response_at | timestamptz, null. Set by the first support reply |
| created_at, updated_at | timestamptz, default now() |

Index idx_sa_support_tickets_tenant_id on tenant_id.

#### Business rules
1. Ticket id on screen is "HH-" plus support_tickets.number with at least 4 digits (number 1005 is HH-1005). The API never shows the uuid.
2. Tenants raise tickets. This module has no create or delete route.
3. List and detail skip tickets with deleted_at set. Change routes also skip them (404).
4. The Super Admin may set status to open, in-progress, waiting-on-client, resolved or closed, and priority to low, medium, high or urgent. Any other word is refused with 422. A status or priority written by the tenant app that is not in these lists is shown as it is.
5. PATCH must send status or priority or both. Unknown fields are refused. A value equal to the stored one writes nothing.
6. resolved_at is set when the status moves into resolved or closed. It is cleared when the status moves out of both. Otherwise it is kept.
7. Each really changed value writes one event row (kind status_changed or priority_changed, actor_type support, actor the Super Admin email) and one audit row.
8. A chat message is stored as a comment: author is the Super Admin email, sender_type support, is_internal_note false. It adds an event of kind replied. The first reply sets first_response_at. Later replies keep it.
9. The chat list shows only comments with is_internal_note false, oldest first. Internal notes of tenant staff are never shown.
10. A remark is appended to sa_support_tickets.remarks as a block "[YYYY-MM-DD HH:MM UTC] <email>" then the text. Blocks are separated by a line of three dashes. A line of exactly three dashes inside a remark text is rewritten with spaces between the dashes. Characters CR, LF and square brackets are removed from the author name, cut to 320 characters.
11. Status history in the detail: the first step is always "open" built from the ticket row (by reported_by or tenant name, type tenant, at date created). Then events of kind status_changed (written by this app) or status (written by the tenant app) that have a to_value, oldest first.
12. Each change route runs in one transaction. The ticket row is locked first (SELECT FOR UPDATE) so two changes to one ticket run in turn. Rows and audit row commit together or not at all.
13. Files: this module only reads. A download link is made only when the attachment row's tenant_id equals the ticket's tenant_id and storage_key starts with voiceai-ticket-attachments/<tenant_id>/images/ or voiceai-ticket-attachments/<tenant_id>/files/, has no ".." and no backslash. The old key shape <tenant_id>_attachments/ is refused. Otherwise the file is listed with url null and a warning is logged.
14. A link is a presigned S3 GET link valid for 900 seconds (15 minutes). It is made on request and never stored. The shown and downloaded name is the filename column, never the key. If S3 is not configured or fails, the file is listed with url null.
15. File kind is "image" when content_type starts with image/, else "file".
16. The audit log never holds message text or an S3 key.
17. List item counts: attachment_count counts all attachment rows. message_count counts comments that are not internal notes.
18. Contract for the tenant app (docs/support-tickets-contract.md): write sender_type and actor_type on purpose; always write tenant_id on child rows equal to the ticket tenant; never hard delete a ticket (set deleted_at); store files under voiceai-ticket-attachments/<tenant_id>/images/ or files/ with the full key in storage_key and the display name in filename; show tenants only non-internal comments from tenant or support. The Super Admin needs s3:GetObject on voiceai-ticket-attachments (all keys under it).

#### Audit actions written
Entity type support_ticket, entity id the ticket display id (for example HH-0023), tenant_id set.

| Action | Written when |
|---|---|
| ticket_status_changed | Status really changed. Holds old and new. |
| ticket_priority_changed | Priority really changed. Holds old and new. |
| ticket_chat_sent | Chat message added. Holds the comment id, not the text. |
| ticket_remark_added | Remark added. Holds the ticket id only. |

Allowed by the sa_audit_log CHECK through migration s2e8b4d6f071.

#### Settings used
- AWS_ACCESS_KEY_ID
- AWS_SECRET_ACCESS_KEY
- AWS_S3_BUCKET
- AWS_REGION (default us-east-1)
- Not used by this module in app code: PII_ENCRYPTION_MASTER_KEY, LLM_KEY_ENCRYPTION_KEY

#### Tests
File tests/test_support_tickets.py: 36 test functions (some parametrized). Covers: tenant app still works unchanged; child rows must carry the ticket's tenant; sender_type and actor_type accept tenant and support only; updated_at and last_message_at triggers; overlay row per ticket and tenant match; ticket id format; old key shape refused; key must sit in the tenant's images or files folder; key tenant must equal the row tenant; name comes from filename column; link only for keys in the tenant folder; storage error leaves file without link; remarks add and read back; list across tenants and filter; deleted ticket hidden and not changeable; detail shows chat, links, remarks and hides internal notes; status history including events written by the tenant app; malformed id; status and priority change with events and audit; resolved_at set and cleared; same value writes nothing; bad change bodies refused; tenant-written status shown as is; chat is a support comment audited without text; message order and first response time; remark goes to the overlay only; empty or too long text refused; 401 without sign-in; overlay and admin-table migrations (refuse rows, add only, down and up); migration adds exactly the support audit actions; PII key base64 handling. S3 is replaced by a fake in tests. No test was run for this document.

#### Open items
- RISK: chat text and S3 file keys are stored as plain text in the database. app/modules/support/store.py line 13: "Comment text and file keys are plain text in the database today (as the admin app writes them). [TO CONFIRM] whether they get encrypted." docs/support-tickets-contract.md line 58 says the same ("Not done yet"). History: commit c8addf8 (2026-12-02) added encryption of chat and S3 keys with the PII master key, derived per tenant. Commit 7a0db49 (2026-12-03) moved tickets to the tenant app's admin tables and sa_support_tickets became the overlay. After that the chat text is read as written by the tenant app (app/modules/support/service.py lines 70 and 91).
- RISK: app/core/crypto.py functions encrypt_for_tenant and decrypt_for_tenant (from about line 94) have no caller in app code. Only tests/test_support_tickets.py line 540 uses them. Their comment still says they are for support ticket chat and S3 file keys, and the comment in app/core/config.py lines 59 to 60 says PII_ENCRYPTION_MASTER_KEY locks support chat and file keys. The comments no longer match what the code does.
- RISK: this module reads and writes tables the tenant app owns, with raw SQL and no model (models.py lines 14 to 16). A column or value change in the tenant app can break these routes without a migration error here.
- RISK: remarks are plain text in sa_support_tickets.remarks (not encrypted).
- [TO CONFIRM] docs/support-tickets-contract.md lines 39 and 56 to 60 say CHECK constraints on status, priority and category are not added. Migration alembic/versions/y9f5b1d3e847_support_tickets_check_values.py adds them. The contract doc is stale on this point. CHECK constraints on created_by_type and on the storage_key prefix: no migration found.
- [TO CONFIRM] Migration y9f5b1d3e847 appears in git only in commit 3c49015 (message "added the deepseek"). Its docstring names a tenant app file (app/schemas/support_ticket.py) and says "a test checks it". No such test is in this repo's four scoped test files. Its position in the alembic chain was not traced.
- [TO CONFIRM] sa_support_tickets.sa_assigned_to (models.py line 28) is never read or written. No route assigns a ticket.
- [TO CONFIRM] app/modules/support/schemas.py ChatMessageOut.unreadable is always false (service.py line 91). It was meant for a decrypt failure that cannot happen now.
- [TO CONFIRM] app/core/s3.py put_object and delete_objects have no caller in app code.
- [TO CONFIRM] Notifications are not built. The contract says each side reads last_message_at and updated_at.
- RISK: the ticket list is cut at 1000 rows with no paging (app/modules/support/service.py line 20).
- [TO CONFIRM] What the Hi and Hello admin app actually writes (status words, category, keys) cannot be checked from this repo.

### 5.16 Screens and navigation (frontend)

Scope: the web app in frontend/ on branch dev-parna. Source was read only. Nothing was built, run or tested for this section. Paths are relative to frontend/. Status words: LIVE (calls the backend), MIXED (live and sample data together), MOCK (static data only), PLACEHOLDER (a stub page with no data and no calls).

#### Stack and build

| Item | Fact as written in the code |
|---|---|
| Package name | hi-and-hello-super-admin, version 0.1.0, private (package.json) |
| Framework | next 16.4.6 (exact) |
| UI library | react 19.3.0 and react-dom 19.3.0 (exact) |
| Other runtime packages | clsx ^2.1.1, lucide-react ^1.77.0 |
| Dev packages | typescript ^5, eslint ^9, eslint-config-next 16.4.6, tailwindcss ^3.4.19, postcss ^8.5.33, autoprefixer ^10.7.0, @types/node ^20, @types/react ^19, @types/react-dom ^19 |
| Scripts | dev = next dev -p 3001; build = next build; start = next start -p 3001; lint = eslint; test = node --test |
| Port | 3001 for dev, start and the container (Dockerfile EXPOSE 3001) |
| TypeScript | strict mode on; path alias "@/" points to the frontend root (tsconfig.json) |
| Lint | eslint-config-next core-web-vitals and typescript presets (eslint.config.mjs) |
| Styling | Tailwind 3, app/styles.css, app/components/dashboard/dashboard.css |
| Fonts | Automat Grotesk (woff2) and Lora 600 (ttf), self hosted in app/common/fonts |
| Languages | en-US (default), en-GB, hi, bn, ta, te, mr, es, fr, de (app/common/lib/i18n/config.ts). The choice is stored in localStorage key intime-locale. Every string is read as t(key, English fallback). en-GB.json has 30 lines, the other locale files 155. |

next.config.ts:
- experimental.agentFeedback is true. cacheComponents is true. partialPrefetching is true.
- The path "/" redirects to "/login" with a temporary redirect (307).
- It holds 34 rewrites that map public URLs to "/common?view=<key>". There are 18 under /super-admin/ and 16 short aliases (for example /dashboard, /agent-config, /tokens, /pages/manage-tenants).
- No rewrite exists for phone-numbers (see Open items).

Dockerfile:
- Base image node:22-bookworm-slim, user node, workdir /app.
- ARG NEXT_PUBLIC_API_URL is copied into ENV. The file comment says the value is baked into the browser bundle at build time, so each environment builds its own image.
- Steps: npm ci, copy the source, npm run build. Port 3001. Command: npm run start.
- Dev dependencies are kept on purpose, because Next loads next.config.ts at start and needs TypeScript.
- The comment says the host ports (8011 main, 8013 dev) are set in docker-compose.yml, not in this file.

API base URL:
- The variable is NEXT_PUBLIC_API_URL. If it is empty, the code falls back to http://localhost:8008.
- The fallback is written in four places: app/components/tenants/tenant-api.ts (line 53), app/login/page.tsx (line 22), app/components/layout/account-menu.tsx (line 68), app/components/super-admin-layout.tsx (line 21).
- Every call is made to the base URL plus /api plus the path.
- A .env.local file exists in frontend/ and is excluded by .gitignore. Its content was not read.

Page loading model:
- app/common/page.tsx re-exports app/common/page-router.tsx. PageRouter reads the query value view (default "dashboard") and picks the page from a table of 19 keys (page-router.tsx lines 26 to 44). An unknown key calls notFound().
- app/common/layout.tsx is the root layout. It wraps all pages in LanguageProvider and SuperAdminLayout (sidebar, top bar, session gate).
- app/login/layout.tsx is a separate layout with its own html and body.
- All 19 page files sit flat in app/pages.

#### Navigation

Sidebar (app/components/super-admin-sidebar.tsx). 13 entries in 5 sections. Labels are the English fallbacks.

| Section | Entry | URL | View key | Page file | Sidebar line |
|---|---|---|---|---|---|
| Overview | Dashboard | /super-admin | dashboard | app/pages/dashboard.tsx | 26 |
| Founders Section | Revenue & Usage | /super-admin/founder/revenue-usage | founder-revenue | app/pages/founder-revenue.tsx | 31 |
| Permissions and accessability (spelled so in the code) | Manage Tenants | /super-admin/manage-tenants | manage-tenants | app/pages/manage-tenants.tsx | 37 |
| same | Studio Controls | /super-admin/agent-studio | agent-config | app/pages/agent-config.tsx | 38 |
| same | Tenant Telephony | /super-admin/tenant-telephony | tenant-telephony | app/pages/tenant-telephony.tsx | 39 |
| same | Credits and Usage | /super-admin/tokens | tokens | app/pages/tokens.tsx | 40 |
| same | Enable Modules | /super-admin/modules | modules | app/pages/modules.tsx | 41 |
| Platform Settings | AI Service Console | /super-admin/settings | settings | app/pages/settings.tsx | 47 |
| same | Telephony | /super-admin/telephony | telephony | app/pages/telephony.tsx | 48 |
| same | Audit Logs | /super-admin/audit-logs | audit-logs | app/pages/audit-logs.tsx | 49 |
| same | Profile | /super-admin/profile | profile | app/pages/profile.tsx | 50 |
| Operations | Support Tickets | /super-admin/support-tickets | support-tickets | app/pages/support-tickets.tsx | 56 |
| same | Phone Numbers | /super-admin/phone-numbers | phone-numbers | app/pages/phone-numbers.tsx | 57 |

Sidebar behaviour:
- A toggle button collapses it to an icon rail (76 px) or expands it (252 px).
- The Dashboard Add KPI panel folds it while the panel is open.
- The Dashboard link matches the exact path. Other links also match sub paths (line 62).
- The URL constants and the old URL aliases are in app/common/lib/routes.ts.

Pages that exist but are not in the sidebar (reachable only by typing the URL):

| View key | URL (rewrite) | Page file |
|---|---|---|
| ai-service-console | /super-admin/ai-service-console | app/pages/ai-service-console.tsx |
| founder-overview | /super-admin/founder | app/pages/founder-overview.tsx |
| founder-unit-economics | /super-admin/founder/unit-economics | app/pages/founder-unit-economics.tsx |
| founder-client-portfolio | /super-admin/founder/client-portfolio | app/pages/founder-client-portfolio.tsx |
| founder-product-strategy | /super-admin/founder/product-strategy | app/pages/founder-product-strategy.tsx |
| founder-risks | /super-admin/founder/risks | app/pages/founder-risks.tsx |

Note: the sidebar entry "AI Service Console" opens app/pages/settings.tsx, not app/pages/ai-service-console.tsx.

Shell shown on every page after login (app/components/super-admin-frame.tsx):
- A top bar with a search box. The code comment says the box is sample only and searches nothing (line 45). Founder pages other than Revenue & Usage and Client Portfolio show a breadcrumb instead.
- A language menu (10 languages).
- A notification bell. The list is always empty and reads "Nothing new." (app/components/layout/notification-menu.tsx line 41).
- An account menu. It shows the name and role from GET /api/profile and has a Log out button.
- A right dock slot that the Dashboard and Revenue & Usage use for the Add KPI panel.

#### Screen by screen

Rule for all backend calls below: they go through request() in app/components/tenants/tenant-api.ts, unless the text says otherwise. Tenant lists on every page come from GET /api/tenants.

##### 1. Dashboard (dashboard, app/pages/dashboard.tsx)
- Purpose: customisable board of KPI cards and widgets for tenants and support.
- Tabs: none.
- Controls: Date range select (Last 7 Days, Last 30 Days, Last 90 Days, All Time; default All Time); Add KPI and Done button that opens the Add KPI panel in the right dock; drag and place board; error banner when a load fails.
- Backend calls, repeated every 60 seconds (POLL_MS, line 29): GET /api/tenants; GET /api/support/tickets.
- Status: MIXED.
  - Live: 11 KPI cards (totalTenants, activeTenants, activationRate, newSignups, inactiveTenants, openTickets, urgentTickets, resolutionRate, topTicketTenant, ticketCategories, pendingVerification; LIVE_KPI_IDS in app/components/dashboard/kpi-catalog.ts line 149) and the 6 widgets (Ticket Activity chart, Tenant Onboarding Funnel, Tickets by Category, Recent Tickets, Top Tenants, Alerts), all computed from the two responses.
  - Zero state, no data source: 3 KPI cards. Revenue shows "Rupee 0", Platform calls "0", LLM tokens "0", each with the caption "No data yet" (dashboard.tsx lines 322 to 326).
  - Sample data: app/components/dashboard/preview-data.ts and KPI_PREVIEW_SAMPLES in kpi-catalog.ts. They are used only inside the Add KPI panel. The code comments say they never reach the page itself.
- Layout is saved in the browser (localStorage key hihello.superadmin.dashboard.layout.v1, kpi-catalog.ts line 305). Default layout: 6 KPIs and 6 widgets.

##### 2. Manage Tenants (manage-tenants, app/pages/manage-tenants.tsx)
- Purpose: list every tenant, open its profile, stage a status change, a password and a data retention value, then save.
- Tabs: none.
- Controls: search field (name, admin, email, billing ID); Status filter (All statuses, On verification, Active, Inactive, each with a count); table with a View button per row; tenant profile drawer with a status select, a Generate password or Reset password button, a Data retention slider (7 stops: 1, 30, 60, 90, 120, 150, 180 days; default 90), Discard and Save changes; a one time password dialog with show and copy.
- Backend calls: GET /api/tenants; PATCH /api/tenants/{id} with body status, issue_password, retention_days.
- Rules in the UI: retention can change only while the staged status is Active. A first password can be generated only while the tenant is On verification; a reset is possible after one exists. The new password is shown once and is not fetched again. Status labels: onboarding is shown as On verification, active as Active, suspended as Inactive.
- Status: LIVE. Evidence: all data comes from listTenants and saveTenant (tenant-api.ts); no mockup-data import.

##### 3. Studio Controls (agent-config, app/pages/agent-config.tsx)
- Purpose: per tenant, set what the tenant can use in Agent Studio.
- Tabs: Agent Config (default), Models, Tools, Knowledge Base.
- Controls: tenant picker (real tenants); Reset to defaults and Save changes; confirm dialog when switching tenant with unsaved changes; warning before closing the browser tab with unsaved live changes; toast that names which parts saved and which did not. A tenant with status suspended locks all tabs.
- Backend calls on load and tenant change:
  - GET /api/tenants/{id}/llm-models
  - GET /api/stt/models, GET /api/tenants/{id}/stt-allocations, GET /api/tenants/{id}/stt-providers
  - GET /api/tts/models, GET /api/tenants/{id}/tts-allocations, GET /api/tenants/{id}/tts-providers
  - GET /api/tenants/{id}/kb-settings
  - GET /api/tenants/{id}/agent-config
- Backend calls on Save (each card on its own; all or none inside a card):
  - PUT /api/tenants/{id}/llm-models (body: enabled, providers)
  - PUT /api/tenants/{id}/stt-allocations/bulk, then a re-read
  - PUT /api/tenants/{id}/tts-allocations/bulk, then a re-read
  - PUT /api/tenants/{id}/kb-settings (body: status, max_file_size_mb, max_number_of_files)
  - PUT /api/tenants/{id}/agent-config (body: max_agents, max_versions_per_agent)
- Status: MIXED. Per tab:
  - Agent Config tab: LIVE. Maximum agents and maximum versions per agent; ranges and presets come from the server.
  - Models tab: LIVE. Three cards (language models, speech to text, text to speech). The tenant gets a provider first, then its models. The default is all off.
  - Tools tab: MOCK. Two switches, Tools and Regression Tests. The values come from SAMPLE_PERMISSIONS or PLATFORM_DEFAULTS (app/mockup-data/agent-studio.ts) through usePermissionDraft and are kept in memory. When only this tab is changed, Save calls draft.save() and sends no request (agent-config.tsx lines 312 to 315). The page comment says the edits are lost on reload (lines 54 and 55).
  - Knowledge Base tab: LIVE. Enable switch, maximum file size in MB, maximum number of files.
- The sample model cards in app/components/agent-studio/permissions-panel.tsx are fallbacks. This page always passes the live cards, so the sample cards are not shown here.

##### 4. Credits and Usage (tokens, app/pages/tokens.tsx)
- Purpose: per tenant, allocate monthly amounts per provider.
- Tabs: LLMs (default), STT, TTS. Each tab has its own header, tenant picker and Save.
- Controls: tenant picker; Discard changes and Save changes; per provider row an Enable edit button, then arrows or a typed number; summary cards; confirm dialog on tenant switch with unsaved edits; toast; warning before closing the tab with unsaved edits.
- Backend calls:
  - LLMs tab: GET /api/tenants/{id}/llm-limits; PUT /api/tenants/{id}/llm-limits (body: limits)
  - STT tab: GET /api/tenants/{id}/stt-providers; PUT /api/tenants/{id}/stt-limits (body: limits)
  - TTS tab: GET /api/tenants/{id}/tts-providers; PUT /api/tenants/{id}/tts-limits (body: limits)
- Status: MIXED, on all three tabs.
  - Live: the allocation per provider and the pool rule. The provider limit set in the AI Service Console is a shared pool. The box stops at what is left, and the server checks again.
  - Sample data: the "Used this month" and "Available" cards use sampleUsed() from app/mockup-data/token-usage.ts (app/components/tokens/llm-tokens-page.tsx lines 107 to 109). The STT and TTS cards carry the caption "Sample usage". The file says the numbers are made up and never change what is saved. The per row usage bar is hidden.

##### 5. Enable Modules (modules, app/pages/modules.tsx)
- Purpose: per tenant, switch pages of the tenant app on or off and cap them to View or Edit, down to sub pages, tabs and buttons.
- Tabs: none. Module cards open into sub page cards, which open into tab and button cards.
- Controls: tenant picker; Reset to defaults and Save changes; a switch per module; an Edit or View picker per module, sub page, tab and button; a Tenant Overview banner with counts; confirm dialog before switching a module off or lowering to View; toast; warning before closing the tab with unsaved changes.
- Backend calls: GET /api/tenants/{id}/modules; PUT /api/tenants/{id}/modules (body: enabled, levels).
- Rules in the UI: a child cannot be higher than its parent. The page is locked when the tenant is suspended or has no admin user. The default is all off and Edit everywhere.
- Status: MIXED.
  - Live: which pages are on, the levels, the sub pages, tabs and buttons, the admin flag and the tenant status.
  - Static: the list of modules and groups (5 groups, 15 modules), their names, hints and descriptions come from app/mockup-data/modules.ts. The file says the descriptions are placeholder wording.

##### 6. AI Service Console (settings, app/pages/settings.tsx)
- Purpose: platform wide providers for all tenants. Opened from the sidebar entry "AI Service Console".
- Tabs: LLMs (default), STT, TTS. The page comment says all tabs are live.
- Controls: a header button that reads Add LLM Provider, Add STT or Add TTS by tab; a provider list (columns Provider, Models, API key, Credit, Last checked, Enabled, Actions); an on or off switch; a View drawer; an Edit form (provider, models, API key); a Delete dialog that shows the impact and asks for the provider name. The API key is write only.
- Backend calls, LLMs tab:
  - GET /api/llm/providers; GET /api/llm/models; GET /api/llm/models?provider_id=
  - PATCH /api/llm/providers/{id}/status
  - POST /api/llm/providers/setup
  - DELETE /api/llm/providers/{id}/credential; POST /api/llm/providers/{id}/credential/validate
  - GET /api/llm/providers/{id}/delete-impact; DELETE /api/llm/providers/{id}?confirm=name
- Backend calls, STT tab: GET /api/stt/providers; PATCH /api/stt/providers/{id}/status; POST /api/stt/providers/setup; GET /api/stt/providers/{id}/delete-impact; DELETE /api/stt/providers/{id}?confirm=name; GET /api/stt/versions; GET /api/stt/models.
- Backend calls, TTS tab: the same set under /api/tts/.
- The STT and TTS forms also take a provider balance (unit credits or minutes, amount, paid amount, currency USD, INR, AED or BDT; app/components/settings/provider-balance.ts) and versions with model names. Nothing is checked with the speech provider.
- Status: LIVE. Evidence: all three tabs call the endpoints above; no mock data is passed to them.

##### 7. Telephony (telephony, app/pages/telephony.tsx)
- Purpose: the four phone carriers every tenant can use: Twilio, Vobiz, AVOXI, Telnyx.
- Tabs: none.
- Controls per carrier: on or off switch; Edit credentials button that opens a form with the carrier fields, a label and Concurrent Calls (default 3, whole number from 1); Remove credentials button. Secret fields have a show and hide eye.
- Backend calls: GET /api/telephony/providers; PATCH /api/telephony/providers/{id}/status; GET /api/telephony/providers/{id}/credentials (only when the form opens); PUT /api/telephony/providers/{id}/credentials (body: fields, credential_label, concurrent_calls); DELETE /api/telephony/providers/{id}/credentials.
- Status: LIVE. Evidence: app/components/settings/telephony-api.ts; no mock data.

##### 8. Tenant Telephony (tenant-telephony, app/pages/tenant-telephony.tsx)
- Purpose: share each carrier's concurrent calls between tenants. The carrier pool is the Concurrent Calls value set on the Telephony page. All tenants together cannot exceed it, and the server refuses a save that does not fit.
- Tabs: none.
- Controls: tenant picker; Discard changes and Save changes; a table of carriers with the tenant's phone numbers and an Allowed concurrent calls box (Edit, then Done makes a draft); confirm dialog when switching tenant with drafts; toast.
- Backend calls: GET /api/tenants/{id}/concurrent-calls; PUT /api/tenants/{id}/concurrent-calls (body: allocations list of provider_id and concurrent_calls).
- Rules in the UI: only an Active tenant can be changed. A value is a whole number from 0 up to the pool minus what other tenants hold (app/components/tenant-telephony/calls-rule.ts).
- Status: LIVE. Evidence: the page and its API file; tests/tenant-telephony.test.cjs checks that no sample data is left.

##### 9. Profile (profile, app/pages/profile.tsx)
- Purpose: the account holder's photo, personal details, account and organisation data, sessions, password and security.
- Tabs: none. Cards on one page.
- Controls: Edit photo and Delete photo; Edit Details with Save details and Discard (full name and phone are editable, email and role are read only); Active Sessions list with Refresh, Sign out all and a Sign out menu per session; Change Password panel with a strength meter and 5 rules; a Two-Step Verification switch.
- Backend calls: GET /api/profile; PATCH /api/profile (body: full_name, phone_number); GET /api/auth/sessions (also every 60 seconds while the tab is visible); POST /api/auth/sessions/sign-out-others; DELETE /api/auth/sessions/{id}. Photo calls go to the frontend route /profile-photo (GET image, POST upload, DELETE remove), not to the backend.
- Status: MIXED.
  - Live: name, email, phone, role, organisation name, organisation ID, Member Since, the sessions list and its sign out actions, and the photo.
  - Sample or local only: Last Sign In (text from SAMPLE_ACCOUNT, line 597), Account Status (text from SAMPLE_ACCOUNT, line 602), Change Password (checks the 5 rules and sends nothing; the toast says "Password changed (sample). Nothing was sent to a server.", line 776), and the Two-Step Verification switch (local state set to true, line 343).
- A photo over 700 KB is shrunk in the browser to at most 800 px as WebP before upload.

##### 10. AI Service Console placeholder (ai-service-console, app/pages/ai-service-console.tsx)
- Purpose: a stub for a future console. It shows the card "Not available yet" and the text "This page is being planned. Nothing here is live."
- Tabs and controls: none. Backend calls: none.
- Status: PLACEHOLDER. Evidence: the page file holds only a header and the notice card. It is not in the sidebar.

##### 11. Support Tickets (support-tickets, app/pages/support-tickets.tsx)
- Purpose: tickets that tenant admins raise in the Hi and Hello app, read from the database.
- Tabs: none.
- Controls: tenant picker (All tenants plus each tenant with its ticket count and status); four KPI cards (Total, Priority, In Progress, Resolved); search; filters Status, Priority, Category; sort by date (Latest to Oldest, Oldest to Latest); date range picker (starts unselected); table with a View button per row; ticket drawer with description, attachments (image viewer, file download), status and priority selects, status history, and a chat box with a Send button. The list reloads every 60 seconds while the tab is visible.
- Backend calls: GET /api/support/tickets; GET /api/support/tickets/{id}; PATCH /api/support/tickets/{id} (body: status, priority); POST /api/support/tickets/{id}/chat (body: text).
- Values: statuses open, in-progress, waiting-on-client, resolved, closed. Priorities urgent, high, medium, low. Categories bug, billing, feature-request, agent-quality, general.
- Status: LIVE. Evidence: app/components/support/ticket-api.ts; no mock data is imported.

##### 12. Audit Logs (audit-logs, app/pages/audit-logs.tsx)
- Purpose: a read only list of what the Super Admin did, newest first. The page text says rows cannot be changed or deleted.
- Tabs: none.
- Controls: Refresh; Verify (checks the hash chain on the server); Export CSV; Export JSON; filters (search with a 350 ms pause, Tenant, Area, Action, Result, date from, date to, request ID); table with a View button per row; detail drawer; Load older rows (page size 50).
- Backend calls: GET /api/audit-logs/meta; GET /api/audit-logs (with limit, before_seq and filters); GET /api/audit-logs/verify; GET /api/audit-logs/export?format=csv or json; GET /api/tenants (for the Tenant filter).
- Status: LIVE. Evidence: app/components/audit/audit-api.ts; no mock data.

##### 13. Phone Numbers (phone-numbers, app/pages/phone-numbers.tsx)
- Purpose: every phone number of every tenant, read only: carrier, status, purchase date, price, carrier reference.
- Tabs: none.
- Controls: Tenant filter (All tenants or one); Show removed filter (Active only, Include removed). No create or edit control.
- Backend calls: GET /api/phone-numbers (optional tenant_id and include_deleted=true); GET /api/tenants.
- Status: LIVE. Evidence: app/components/phone-numbers/phone-numbers-api.ts; no mock data. See Open items for the missing rewrite.

##### 14. Founder Overview (founder-overview, app/pages/founder-overview.tsx)
- Purpose: stub. Shows a header and the text "This page is not built yet."
- Tabs, controls, backend calls: none.
- Status: PLACEHOLDER. Evidence: the page file holds only the header and that text. Not in the sidebar.

##### 15. Founder, Revenue & Usage (founder-revenue, app/pages/founder-revenue.tsx)
- Purpose: customisable board for revenue, usage, cost and tenants (same board component as the Dashboard).
- Tabs: none.
- Controls: Date range picker (default month to date; the page comment says it changes nothing yet); Add KPI and Done button; board with 12 KPI cards and 8 widgets in the categories Revenue, Usage, Cost and Savings, Tenants. The default layout is 6 KPI cards (totalRevenue, grossMargin, activeTenants, totalCalls, llmUsage, serviceCost) and no widgets. The layout is saved in localStorage key hihello.superadmin.revenue.layout.v4.
- Backend calls: GET /api/tenants, every 60 seconds.
- Status: MIXED.
  - Live: the Active Tenants card (count and split by status).
  - Zero state, no data source: all other cards show 0 and "No data yet". The 8 widgets draw empty states. The page comment says there is no billing or usage API yet.
  - Sample data: numbers in revenue-sample.ts, revenue-sample-widgets.tsx and mockup-data/founder-revenue.ts appear only in the Add KPI preview panel.

##### 16. Founder, Unit Economics & Targets (founder-unit-economics, app/pages/founder-unit-economics.tsx)
- Purpose: unit economics against targets.
- Tabs: none.
- Controls: Date range picker only (default Last 30 Days; the page comment says it does not change the data). Sections: 4 headline cards with sparklines, Contribution Margin Trend, Cost Breakdown donut, Unit Economics per active user, LTV vs CAC, Payback Period, Revenue vs Cost Trend, Target Progress, Key Unit Economics KPIs table, Key Takeaways text built from the sample values.
- Backend calls: none.
- Status: MOCK. Evidence: all figures come from app/mockup-data/founder-unit-economics.ts and founder-revenue.ts; the page comment says "Sample data only". Not in the sidebar.

##### 17. Founder, Client Portfolio, Tenant View (founder-client-portfolio, app/pages/founder-client-portfolio.tsx)
- Purpose: one tenant at a glance for the founder.
- Tabs: none. A Segmented control switches the trend view between Calls, AI Tokens and Revenue.
- Controls: tenant picker (sample tenants); Date range picker; KPI cards (Total Agents, Total Calls, AI Usage, Revenue, Health Score with an info popover); Usage Trend chart; Call Volume by Type donut; Agent Performance Summary; Tenant Details; Plan & Consumption.
- Backend calls: none.
- Status: MOCK. Evidence: data from CLIENT_TENANTS (app/mockup-data/founder-clients.ts) and REVENUE_DAILY (mockup-data/founder-revenue.ts); the page comment says "Sample data only". The health info text says "Sample data". Not in the sidebar.

##### 18. Founder, Product & Strategy (founder-product-strategy, app/pages/founder-product-strategy.tsx)
- Purpose: stub. Shows a header and the text "This page is not built yet."
- Tabs, controls, backend calls: none.
- Status: PLACEHOLDER. Evidence: the page file holds only the header and that text. Not in the sidebar.

##### 19. Founder, Risks & Watchlist (founder-risks, app/pages/founder-risks.tsx)
- Purpose: stub. Shows a header and the text "This page is not built yet."
- Tabs, controls, backend calls: none.
- Status: PLACEHOLDER. Evidence: the page file holds only the header and that text. Not in the sidebar.

Summary of status:

| Status | Count | Pages |
|---|---|---|
| LIVE | 7 | Manage Tenants, AI Service Console (settings), Telephony, Tenant Telephony, Support Tickets, Audit Logs, Phone Numbers |
| MIXED | 6 | Dashboard, Studio Controls, Credits and Usage, Enable Modules, Profile, Founder Revenue & Usage |
| MOCK | 2 | Founder Unit Economics & Targets, Founder Client Portfolio |
| PLACEHOLDER | 4 | AI Service Console placeholder, Founder Overview, Founder Product & Strategy, Founder Risks & Watchlist |

Total: 19 pages.

#### Session and security in the browser

Login (app/login/page.tsx):
- Form with Email and Password (show or hide eye) and a Log In button.
- It sends POST /api/auth/login with JSON email and password, with credentials included, so the refresh cookie is set by the backend.
- On success it writes the access token to sessionStorage key hi_hello_access_token, and the current time to hi_hello_last_activity and hi_hello_last_refresh. It then fires the profile refresh event and goes to /super-admin.
- On failure it shows the server detail text, or "Unable to sign in. Please check your credentials."
- The page has no code that skips the form when a session already exists.

Token storage and calls:
- The access token lives in sessionStorage, not in localStorage and not in a cookie.
- request() adds the header Authorization: Bearer token when a token exists. It does not set credentials include.
- Auth calls (login, logout, refresh) use fetch directly with credentials include.

Session gate (app/components/super-admin-layout.tsx), used on every page except login:
- The page content always renders, but the shell is hidden until the session check passes.
- A check runs at start and every 30 seconds (30000 ms).
- No token: logout.
- Last activity missing or 900000 ms (15 minutes) old or more: logout.
- Otherwise the shell shows. If the last refresh is under 420000 ms (7 minutes) old, nothing more happens. If not, it calls POST /api/auth/refresh with credentials included. One shared in flight request is used, because the refresh cookie is single use (code comment). On success the new access token and refresh time are stored. On failure: logout.
- Activity is recorded on click, keydown, mousemove, scroll and touchstart.
- Logout clears the three sessionStorage keys, sends POST /api/auth/logout (errors ignored) and goes to /login. The account menu Log out button does the same.

Error handling in request() (tenant-api.ts):
- A non-OK reply throws an Error with the detail string from the JSON body, or "Request failed (status)".
- A 204 reply returns nothing.
- There is no 401 handling: no refresh retry, no redirect to login inside request(). The page shows the message in its own banner or toast.

Route protection:
- It is client side only. No middleware or proxy file exists in frontend/ or frontend/app.

Profile photo route (app/profile-photo/route.ts):
- It stores one file, public/sa-profile/profile.png. The same path is used for every user.
- GET returns the file as image/png with Cache-Control no-store and X-Content-Type-Options nosniff. It returns 404 when the file is missing.
- POST takes a multipart field "photo". It accepts image/png, image/jpeg and image/webp only (415 otherwise), a size up to 2 MB (413 otherwise), and checks the file header bytes (415 if they do not match). It writes a temporary file and renames it to profile.png.
- DELETE removes the file and always answers ok.
- The route has no authentication or authorisation check in its code. See Open items.

#### Frontend tests

How to run: npm test runs node --test (package.json). The files are CommonJS (.cjs) under tests/. They use the Node test runner. Most compile one TypeScript file with the typescript package, or read source files as text and check strings and patterns.

Limit: source and logic checks only. No component is rendered, no browser is used and no network call is made. Nothing was run for this document, so no pass or fail result is stated. A search of tests/ finds no test for the Dashboard, Manage Tenants page, Studio Controls page, Support Tickets, Phone Numbers, the Founder pages, the login page, the session gate or the profile photo route.

The tests folder holds 14 files: 13 test files and 1 data file. A search finds 171 top level test() calls in total.

| File | What it checks |
|---|---|
| tests/audit-view.test.cjs (12) | Audit Logs rules in app/components/audit/audit-view.ts, the query names against the backend, and that the page is wired into routes, rewrites, router and sidebar. |
| tests/llm-limits-view.test.cjs (13) | Credits and Usage LLM rules in app/components/tokens/llm-limits-view.ts: changed providers only, totals, box maximum, step, notes. |
| tests/llm-token-limit.test.cjs (7) | The token limit field of the Add and Edit LLM form (app/components/settings/llm-token-limit.ts) and the request field names. |
| tests/modules-levels.test.cjs (13) | Edit and View rules in app/components/tenants/modules-api.ts: lowest level wins, key mapping, grouping by sub page, save body. |
| tests/profile-empty.test.cjs (3) | The Profile screen and account menu handle an account with no saved profile row (null date, email fallback). |
| tests/provider-balance.test.cjs (8) | Balance rules in app/components/settings/provider-balance.ts used by STT and TTS: required fields, decimals, request body, units, currencies. |
| tests/speech-limits-view.test.cjs (9) | Credits and Usage STT and TTS rules in app/components/tokens/speech-limits-view.ts: amounts as text, pool maximum, step, units kept apart. |
| tests/stt-view.test.cjs (41) | Settings STT rules in app/components/settings/stt-view.ts: slug and placeholder rules, key and version checks, request building, deprecated models, tenant model list. |
| tests/tts-view.test.cjs (41) | The same checks for Settings TTS in app/components/settings/tts-view.ts. |
| tests/telephony-credentials.test.cjs (8) | The carrier credentials form, by source text: eye on secret fields only, values fetched only when the form opens, Concurrent Calls default 3. |
| tests/telephony-page.test.cjs (4) | Telephony is its own page: route, rewrites, router view, sidebar position, no Telephony tab left in the AI Service Console. |
| tests/tenant-retention.test.cjs (6) | The retention slider: 7 stops, default 90, staged until Save, editable only while Active, retention_days in the save request. |
| tests/tenant-telephony.test.cjs (6) | Tenant Telephony: wiring, three columns, edit then save flow, server calls, and the pool rule functions in calls-rule.ts. |
| tests/provider-name-vectors.json | Data only: name and slug pairs shared by the STT and TTS tests. |

#### Dead code and sample data left in the code

Findings below come from searching for imports in app/ and tests/. A file listed as unused has no importer found.

Unused files and exports:
- app/components/admin-switcher.tsx (AdminSwitcher): no importer.
- app/components/tokens/speech-allocation-panel.tsx: no importer.
- app/components/settings/speech-sample-api.ts: no importer. A comment in app/components/settings/llm-providers-api.ts says it is no longer used by any tab.
- setLlmProviderKey in app/components/settings/llm-providers-api.ts (line 58): exported, no caller.
- app/mockup-data/customer-support.ts, app/mockup-data/support.ts, app/components/customer-support/types.ts, app/components/customer-support/ticket-model.ts: no live page imports them.
- app/mockup-data/linked-numbers.ts, app/components/linked-numbers/mask-number.ts, app/components/linked-numbers/types.ts: no live page imports them.
- Exports with no importer: SAMPLE_TOKEN_ALLOCATIONS, SAMPLE_TOKEN_USAGE, DEFAULT_TOKEN_ALLOCATIONS (app/mockup-data/tokens.ts); SAMPLE_SPEECH_ALLOCATIONS, SAMPLE_SPEECH_USAGE, DEFAULT_SPEECH_ALLOCATIONS (app/mockup-data/speech-allocations.ts); SAMPLE_PROFILE, TIMEZONES, LANGUAGES (app/mockup-data/profile.ts).
- The prop sample of ProviderSettingsTab exists, but app/pages/settings.tsx never passes it.

Sample tenant model still mounted:
- SuperAdminProvider (app/components/context/super-admin-context.tsx) is mounted in the layout and holds SAMPLE_ADMINS from app/mockup-data/admins.ts.
- It is read by use-permission-draft.ts (used by the Studio Controls Tools tab), use-tenant-locked.ts, inactive-tenant-notice.tsx and admin-switcher.tsx.
- It uses the statuses trial, active, suspended, offboarding (app/components/tenants/tenant-status.ts). The real tenant statuses are onboarding, active, suspended (tenant-api.ts).

Sample data used on screen:
- Studio Controls Tools tab: app/mockup-data/agent-studio.ts (SAMPLE_PERMISSIONS, PLATFORM_DEFAULTS).
- Credits and Usage cards: app/mockup-data/token-usage.ts.
- Enable Modules module list: app/mockup-data/modules.ts.
- Profile: SAMPLE_ACCOUNT in app/mockup-data/profile.ts.
- Founder Unit Economics, Client Portfolio: app/mockup-data/founder-unit-economics.ts, founder-clients.ts, founder-revenue.ts.
- Add KPI preview panels of the Dashboard and Revenue & Usage: preview-data.ts, KPI_PREVIEW_SAMPLES, revenue-sample.ts, revenue-sample-widgets.tsx.

Markers: a search of app/ and tests/ finds no TODO, FIXME, XXX or HACK. The code carries "TO CONFIRM" notes in these files: app/components/dashboard/kpi-catalog.ts, app/components/founder/revenue-board.ts, revenue-labels.ts, revenue-widgets.tsx, revenue-sample.ts, revenue-sample-widgets.tsx, health-breakdown.tsx, app/pages/founder-revenue.tsx, and app/mockup-data/agent-studio.ts, founder-clients.ts, founder-unit-economics.ts, modules.ts, profile.ts, speech-allocations.ts, token-usage.ts, tokens.ts.

#### Open items

1. RISK: Phone Numbers link may not open. The sidebar links to /super-admin/phone-numbers (app/components/super-admin-sidebar.tsx line 57) and the router has the key phone-numbers (app/common/page-router.tsx line 38), but next.config.ts has no rewrite for it (the file has no match for "phone-numbers"). Every other sidebar entry has a rewrite. It was not run.
2. [TO CONFIRM] Login comment versus layout. app/login/page.tsx line 33 and app/components/layout/account-menu.tsx line 26 say the account menu is already mounted on the login page. app/login/layout.tsx is a separate layout that does not include it.
3. [TO CONFIRM] Manage Tenants subtitle says "or create a new tenant" (app/pages/manage-tenants.tsx line 117). The page has no create control, and its own comment says there is no create or delete.
4. [TO CONFIRM] AGENTS.md lists 5 page files in app/pages. The folder holds 19.
5. RISK: request() has no 401 handling (app/components/tenants/tenant-api.ts lines 56 to 76). Only the 30 second session check moves the user to login.
6. RISK: the route app/profile-photo/route.ts has no authentication check and writes one global file for all users.
7. RISK: route protection is client side only. No middleware or proxy file exists. The page content renders in the browser tree and is hidden by an attribute until the check passes (app/components/super-admin-layout.tsx line 69).
8. [TO CONFIRM] Data source for the Revenue, Platform calls and LLM tokens KPIs (Dashboard) and for the Revenue & Usage cards. The code says no API exists yet (kpi-catalog.ts line 8, revenue-board.ts line 3).
9. [TO CONFIRM] Source of real usage and remaining amounts for Credits and Usage. The code names the SaaS application (app/mockup-data/token-usage.ts line 3).
10. [TO CONFIRM] Behaviour of Enable Modules when the server returns a page key that is not in app/mockup-data/modules.ts. The page loops over the static list.
11. [TO CONFIRM] Why two AI Service Console pages exist: the sidebar entry opens app/pages/settings.tsx, and app/pages/ai-service-console.tsx is a stub reachable by URL only.
12. [TO CONFIRM] Release scope of Founder Unit Economics and Client Portfolio. Both run on sample data and are not in the sidebar.
13. RISK: Profile security controls are not wired. Change Password sends nothing and the 2FA switch is local state (app/pages/profile.tsx lines 343, 776). The screen shows them as normal controls.
14. RISK: the default API address http://localhost:8008 is written in 4 files. A build made without NEXT_PUBLIC_API_URL points the browser at localhost.
15. [TO CONFIRM] Access token lifetime against the 7 minute refresh window. It is not visible from the frontend.
16. [TO CONFIRM] Purpose of the flags experimental.agentFeedback, cacheComponents and partialPrefetching in next.config.ts. The code gives no reason.
17. [TO CONFIRM] Comment in app/components/support/image-viewer.tsx line 42 says it shows "a sample attachment from the public folder". The ticket drawer passes private storage links to it.
18. [TO CONFIRM] Release scope of the top bar search box and the notification bell. Both do nothing today (super-admin-frame.tsx line 45, notification-menu.tsx line 9).
19. RISK: test coverage is limited to rules and source text. Pages, login, the session gate and the photo route have no test (see Frontend tests).
20. [TO CONFIRM] Whether the older sample tenant model (SuperAdminProvider, trial and offboarding statuses) will be removed. It is still mounted and still feeds the Tools tab draft.

## 6. Data model and migrations

Source: backend/alembic/versions (133 files), backend/app, backend/docs, tests/conftest.py. Alembic itself could not be run here (package not installed), so the graph below comes from reading revision and down_revision in every file.

### 6.1 Table inventory

Facts
- Tables created by migrations, distinct names: 80. Of these, 3 were renamed (knowledge_collections to knowledge_bases and agent_knowledge_collections to agent_knowledge_bases by 9dc7abd37172; user_consents to consents by b2c8e4a1d935) and 4 were dropped (agent_tools and sip_trunks by 284517137ffb; knowledge_chunks by a7e2d4f9c153; tenant_ai_defaults by x8e4a0c2d596f). The table tools was dropped by 284517137ffb and created again by c7d3e9a5f210. Tables live at head by name: 76, of which 26 start with sa_ and 50 do not.
- Models declared in backend/app (grep __tablename__): 26, all with the sa_ prefix, one per sa_ table. No model declares a non-sa_ table. Non-sa_ tables are reached with raw SQL.
- Stated as read by the tenant app (docs/db-grants.sql lines 40-44): sa_tenant_agent_config, sa_tenant_access_caps, sa_tenant_data_retention, sa_tenant_concurrent_calls, sa_kb_details.
- Also stated as read by the SaaS app in migration docstrings: sa_llm_models (e5a1c8d2f937), sa_stt_models (h9e4f2c6d130).
- No code in backend/app references consents, app_audit_log, call_usage, call_usage_items, agents, calls, contacts, campaigns, leads, tools, integrations, knowledge_bases, do_not_call_numbers, recycle_bin_settings, tenant_storage_settings, api_keys or evaluators in a SQL statement (grep for FROM, JOIN, INTO, UPDATE). Migration e5f1b7d4a368 states the SA app does not read consents (confirmed 2026-12-09).
- Inventory of the 76 live tables:

| Table | Owner according to code or docs | Created by (migration) | Module in backend/app that uses it |
|---|---|---|---|
| agent_knowledge_bases | [TO CONFIRM] no statement in code or docs | 9dc7abd37172 (rename of agent_knowledge_collections, created 84281ddfc543) | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| agent_routing_rules | [TO CONFIRM] no statement in code or docs | f19c8a3d7e42 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| agent_versions | [TO CONFIRM] no statement in code or docs | b7d4f8e2a1c9 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| agents | [TO CONFIRM] no statement in code or docs | 84281ddfc543 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| api_audit_log | [TO CONFIRM] no statement in code or docs | b9e4c7a1d352 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| api_idempotency_keys | [TO CONFIRM] no statement in code or docs | f3d7b1a9c582 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| api_keys | [TO CONFIRM] no statement in code or docs | b9e4c7a1d352 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| app_audit_log | Brought in "from the SaaS repo" per commit b9bd795. Docstring: application audit record, built like sa_audit_log. | d4e0a6c3f257 | none |
| auth_identities | db-grants.sql section 4 "SaaS tables". SELECT only. | a5e9c2d7b184 | tenants (raw SQL) |
| call_usage | [TO CONFIRM] no statement in code or docs | w7d3f9b1c485 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| call_usage_items | [TO CONFIRM] no statement in code or docs | w7d3f9b1c485 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| calls | [TO CONFIRM] no statement in code or docs | 84281ddfc543 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| campaign_contacts | [TO CONFIRM] no statement in code or docs | e8b4c1f6a237 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| campaigns | [TO CONFIRM] no statement in code or docs | e8b4c1f6a237 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| consents | Brought in "from the SaaS repo" per commit messages bedfbd5, 1d3a00e, f424238. Migration e5f1b7d4a368 says the SA app does not read it. | b2c8e4a1d935 (rename of user_consents, created c3a9f1d7b246) | none |
| contact_audit_logs | [TO CONFIRM] no statement in code or docs | 84281ddfc543 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| contacts | [TO CONFIRM] no statement in code or docs | 84281ddfc543 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| developer_settings | [TO CONFIRM] no statement in code or docs | b9e4c7a1d352 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| do_not_call_numbers | [TO CONFIRM] no statement in code or docs | d7b3f9a2c418 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| dynamics_lexicon | [TO CONFIRM] no statement in code or docs | d9e5f3b8a426 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| evaluators | [TO CONFIRM] no statement in code or docs | f3c7a1d9e824 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| integration_deliveries | [TO CONFIRM] no statement in code or docs | e5b1d7f3a928 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| integrations | [TO CONFIRM] no statement in code or docs | a9d4e7c2b531 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| knowledge_bases | [TO CONFIRM] no statement in code or docs | 9dc7abd37172 (rename of knowledge_collections, created 84281ddfc543) | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| knowledge_documents | [TO CONFIRM] no statement in code or docs | 84281ddfc543 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| lead_activities | [TO CONFIRM] no statement in code or docs | e4c9a7b1d205 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| leads | [TO CONFIRM] no statement in code or docs | e4c9a7b1d205 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| mcp_connections | [TO CONFIRM] no statement in code or docs | c4f8a2d6e913 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| pages | db-grants.sql section 4 "SaaS tables" (SELECT). | c5f1a7d93e28 | tenant_modules (raw SQL) |
| password_reset_tokens | [TO CONFIRM] no statement in code or docs | 4f02aafadd32 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| phone_numbers | Tenant app. Comment in tenant_telephony/service.py ("owned by the tenant app") and tests/conftest.py. | d8f2a4c1e930 | phone_numbers, tenant_telephony (raw SQL, read only) |
| playground_sessions | [TO CONFIRM] no statement in code or docs | c5a8e2f4b916 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| recycle_bin_settings | [TO CONFIRM] no statement in code or docs | e2a7c4f9b315 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| refresh_tokens | [TO CONFIRM] no statement in code or docs | a5e9c2d7b184 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| regression_run_results | [TO CONFIRM] no statement in code or docs | e8b2f4a1c963 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| regression_runs | [TO CONFIRM] no statement in code or docs | e8b2f4a1c963 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| regression_scenarios | [TO CONFIRM] no statement in code or docs | e8b2f4a1c963 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| resource_assignments | [TO CONFIRM] no statement in code or docs | 99b038a9c6c3 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| sa_access_items | This repo (Super Admin). Model declared in modules/tenant_modules/models.py | y9f5b1d3e607 | tenant_modules (model and catalogue.py) |
| sa_audit_log | This repo (Super Admin). Model declared in modules/tenants/models.py | c8d1f4a7e925 | model in tenants/models.py:199; written through core/audit.py, read by audit module |
| sa_auth_sessions | This repo (Super Admin). Model declared in modules/auth/models.py | b5e2a8c1d647 | auth (model module) |
| sa_kb_details | This repo (Super Admin). Model declared in modules/kb_settings/models.py | a4f1c8e2b937 | kb_settings (model module) |
| sa_llm_models | This repo (Super Admin). Model declared in modules/llm_registry/models.py | b3f9d1a7c852 | llm_registry (model module) |
| sa_llm_providers | This repo (Super Admin). Model declared in modules/llm_registry/models.py | b3f9d1a7c852 | llm_registry (model module) |
| sa_profile | This repo (Super Admin). Model declared in modules/profile/models.py | q9c4e6a8b732 | profile (model module) |
| sa_stt_models | This repo (Super Admin). Model declared in modules/stt/models.py | g8d3e1b5c029 | stt (model module) |
| sa_stt_provider_versions | This repo (Super Admin). Model declared in modules/stt/models.py | j2a6b4d8f953 | stt (model module) |
| sa_stt_providers | This repo (Super Admin). Model declared in modules/stt/models.py | g8d3e1b5c029 | stt (model module) |
| sa_support_tickets | This repo (Super Admin). Model declared in modules/support/models.py | b6f3a9d2e758 and s2e8b4d6f071 | support (model); written only by this repo, per docs/support-tickets-contract.md |
| sa_telephony_providers | This repo (Super Admin). Model declared in modules/telephony/models.py | n2b6d4f8a913 | telephony (model); also read in phone_numbers and tenant_telephony services |
| sa_tenant_access_caps | This repo (Super Admin). Model declared in modules/tenant_modules/models.py | y9f5b1d3e607 | tenant_modules (model module) |
| sa_tenant_agent_config | This repo (Super Admin). Model declared in modules/tenant_config/models.py | t5b1d7f9a263 | tenant_config (model module) |
| sa_tenant_concurrent_calls | This repo (Super Admin). Model declared in modules/tenant_telephony/models.py | q5e9a7c3b246 | tenant_telephony (model) |
| sa_tenant_data_retention | This repo (Super Admin). Model declared in modules/tenants/retention.py | i9d5f1a3e702 | tenants (retention.py:23) |
| sa_tenant_llm_allocations | This repo (Super Admin). Model declared in modules/llm_allocations/models.py | b3f9d1a7c852 | llm_allocations (model module) |
| sa_tenant_llm_provider_allocations | This repo (Super Admin). Model declared in modules/llm_allocations/models.py | n6e0f8b2d397 | llm_allocations (model module) |
| sa_tenant_page_access | This repo (Super Admin). Model declared in modules/tenant_modules/models.py | 8d3b6f1a4c27 | tenant_modules (model module) |
| sa_tenant_stt_allocations | This repo (Super Admin). Model declared in modules/stt_allocations/models.py | g8d3e1b5c029 | stt_allocations (model module) |
| sa_tenant_stt_provider_allocations | This repo (Super Admin). Model declared in modules/stt_allocations/models.py | o7f1a9c3e408 | stt_allocations (model module) |
| sa_tenant_tts_allocations | This repo (Super Admin). Model declared in modules/tts_allocations/models.py | k3b7c5e9a064 | tts_allocations (model module) |
| sa_tenant_tts_provider_allocations | This repo (Super Admin). Model declared in modules/tts_allocations/models.py | o7f1a9c3e408 | tts_allocations (model module) |
| sa_tts_models | This repo (Super Admin). Model declared in modules/tts/models.py | k3b7c5e9a064 | tts (model module) |
| sa_tts_provider_versions | This repo (Super Admin). Model declared in modules/tts/models.py | k3b7c5e9a064 | tts (model module) |
| sa_tts_providers | This repo (Super Admin). Model declared in modules/tts/models.py | k3b7c5e9a064 | tts (model module) |
| scheduled_calls | [TO CONFIRM] no statement in code or docs | c1a4e9f2b6d3 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| sub_pages | db-grants.sql section 4 "SaaS tables" (SELECT). | c5f1a7d93e28 | tenant_modules (raw SQL, catalogue.py) |
| support_ticket_attachments | Shared. Contract: written by the tenant admin app; read by both. | d7a3b9e5c120 | support (raw SQL) |
| support_ticket_comments | Shared. Contract: tenant admin app writes sender_type tenant; Super Admin writes support. | d7a3b9e5c120 | support (raw SQL) |
| support_ticket_events | Shared. Contract: written by both. | d7a3b9e5c120 | support (raw SQL) |
| support_tickets | Shared. docs/support-tickets-contract.md: tenant admin app creates and edits; Super Admin sets status, priority, resolved_at. | d7a3b9e5c120 | support (raw SQL) |
| tenant_storage_consents | [TO CONFIRM] no statement in code or docs | c5e8a1d3f742 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| tenant_storage_settings | [TO CONFIRM] no statement in code or docs | c5e8a1d3f742 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| tenants | Not stated as owned; db-grants.sql section 4 lists it under "SaaS tables the application reads or changes". SA may UPDATE status, updated_at. | 6641fc7290ca | tenants, tenant_modules, kb_settings, tenant_config, tenant_telephony, llm_allocations, llm_registry, stt, stt_allocations, tts, tts_allocations, audit (raw SQL) |
| tools | [TO CONFIRM] no statement in code or docs | 84281ddfc543 and c7d3e9a5f210 | none found (no FROM, JOIN, INTO or UPDATE reference in backend/app) |
| user_page_access | db-grants.sql section 4 "SaaS tables". SA may SELECT, INSERT, DELETE, UPDATE(level). | 99b038a9c6c3 | tenant_modules (raw SQL) |
| users | db-grants.sql section 4 "SaaS tables". SA may UPDATE password_hash, updated_at. | a5e9c2d7b184 | tenants, tenant_modules (raw SQL) |

Rules
- The 26 models all start with sa_. The migrations o3c7e5a9f024 and p4d8f6b2a135 add columns to the tenant table phone_numbers, and t3a9c1e5b742 and y9f5b1d3e847 change the shared support tables.
- A migration must not import app code that can change later (frozen copies are used in f7c2d9a4b618 and d4b8e1f6a307).

Open items
- [TO CONFIRM] Owner of call_usage and call_usage_items. Created by w7d3f9b1c485 on dev-parna (commit 94a6336). The docstring cites "db_change.md section 22", not in this repo.
- [TO CONFIRM] Owner of each table marked so in the inventory (37 rows).
- [TO CONFIRM] Whether the SA code should treat knowledge_bases, tools and agents as tenant data only. The code does not touch them.
- RISK: env.py (backend/alembic/env.py:8-20) does not import the model modules for sa_tenant_agent_config, sa_tenant_concurrent_calls and sa_tenant_data_retention, so autogenerate may miss them [TO CONFIRM].

### 6.2 Migration chain

Facts
- Files in backend/alembic/versions: 133. Unique revision ids: 131. Root: 84281ddfc543 (initial schema). Current head, one only, computed from the files: q5e9a7c3b246 (sa_tenant_concurrent_calls). The chain tail is o3c7e5a9f024, p4d8f6b2a135, q5e9a7c3b246.
- Merge revisions (down_revision is a pair): 11. They are 0040e4f0bf9a, 601c3634b7b3, a79e0065aef1, abd46ddcff74, ad6555d6d681, b30c2efd9711, c7dc51b31bec, cdf0c95d9de3, f4a9c2e7b153, r1d7f3a9c850, v6c2e8a0d374.
- Fork points (a revision with more than one child, all rejoined later): 10. They are f7c2d9a4b618, f3d7b1a9c582, c3b8e5d1a742, c8d4e2a7f315, p8b3d5f7a621, d4b8e1f6a307, b30c2efd9711 (three children), e5a1c8d2f937, c5e8a1d3f742, s2e8b4d6f071.
- No down_revision points to a missing file.
- main: 95 files, 95 unique revisions, head r1d7f3a9c850. dev-parna: 133 files, head q5e9a7c3b246. main is an ancestor of dev-parna (merge base 3fc40bb equals the main tip, dated 2026-12-01). dev-parna is 73 commits ahead and 0 behind.
- git diff main dev-parna --name-status for the versions folder: 38 lines, all A. No file is modified or deleted. That is 36 new revision ids plus 2 copy files.
- Chain labels (rule based on table prefix, not on authorship): sa_ files 37 (including one copy), merge 11, non-sa_ 80, non-sa_ tables created on dev-parna 3 (w7d3f9b1c485, 8121b65dfe16, x8e4a0c2d596f), shared support tables 2 (t3a9c1e5b742, y9f5b1d3e847). The two sets are interleaved in one chain. Example: k3f8a2c9d716 (tenant table) has down_revision y9f5b1d3e847.
- Evidence of origin: four commits say "from the SaaS repo": bedfbd5 (b2c8e4a1d935), 1d3a00e (c3d9f5b2e146), b9bd795 (d4e0a6c3f257), f424238 (e5f1b7d4a368). Commit e427a6d "align the migration chain with the SaaS repo, one head" added e4c9a7b1d205. No migration file contains the words "copied from the SaaS repo". requirements.txt comment: pgvector is "Imported by the platform migrations copied into alembic/versions". Commit 7bd5b41 (2026-11-25) added 59 migration files at once.
- Duplicate revision ids: 2.

| Revision | Files | Content |
|---|---|---|
| h8c4e0f2d691 | h8c4e0f2d691_calls_recording_storage.py and h8c4e0f2d691_calls_recording_storage copy.py | identical (diff shows no difference); adds calls.recording_storage with a CHECK; down_revision a8d2f6c4e193 |
| i9d5f1a3e702 | i9d5f1a3e702_sa_tenant_data_retention.py and i9d5f1a3e702_sa_tenant_data_retention copy.py | identical; creates sa_tenant_data_retention and widens the audit action CHECK; down_revision h8c4e0f2d691 |

- Commits: originals added in 9669a66 (2026-12-15, "feat(tenants): data retention days per tenant, slider in the Tenant profile panel"). Copies added in b3727de (2026-12-16, "chore(alembic): add the two copy migration files h8c4e0f2d691 and i9d5f1a3e702", body: "Both are identical to the files already in the chain."). The message gives no reason.
- Nothing in tests, workflows or dockerignore refers to the copy names. tests/conftest.py loads the originals. Both copies enter the backend image (Dockerfile copies the whole alembic folder).
- What Alembic does with two files for one revision id: [TO CONFIRM]. My understanding of the library is a warning "Revision ... is present more than once", with one file replacing the other in the map and no extra head. This was not run.
- Head references in text that are stale:
  - ci-cd.yml:118 says the head test "expects head r1d7f3a9c850, the head is now s2e8b4d6f071". Computed head is q5e9a7c3b246.
  - backend/tests/test_llm_token_pool.py:445 asserts get_heads() == ["r1d7f3a9c850"] (test at line 436). Computed head is q5e9a7c3b246, so by reading it the test fails if run.
- Files that were in history and are gone: x8e4a0c2d596_sa_tenant_access_caps.py (added 94a6336, deleted e031c71) and t4a0c6e8d152_merge_support_tickets_and_profile_heads.py (deleted 72b88cb).
- Near identical ids that are different revisions: q9c4e6a8b730 and q9c4e6a8b732; y9f5b1d3e607 and y9f5b1d3e847; e2a7c4f9b315 and e2a7c4f9b613; a1d7f3b9c254 and a1d6e3b8c459. Revision x8e4a0c2d596f has 13 characters.
- The 38 files new on dev-parna (revision ids): 8121b65dfe16, a1b7d3f9c024, a8d2f6c4e193, b2c8e4a1d935, c3d9f5b2e146, d4e0a6c3f257, e2a7c4f9b315, e4c9a7b1d205, e5f1b7d4a368, f3c6b8a1d947, f6a2c8d0b479, g7b3d9e1c580, h8c4e0f2d691 (2 files), i9d5f1a3e702 (2 files), j0e6a2b4c813, k1f7b3c5d924, k3f8a2c9d716, k5a9c1e3b748, l2c8e4a0f957, m3d9f5b1c068, n2b6d4f8a913, o3c7e5a9f024, p4d8f6b2a135, q5e9a7c3b246, q9c4e6a8b732, s2e8b4d6f071, s3f9b5d7c041, t3a9c1e5b742, t5b1d7f9a263, u4b0d2f6c853, v6c2e8a0d374, w7d3f9b1c485, x8e4a0c2d596f, y9f5b1d3e607, y9f5b1d3e847, z0a6c2e4f718. Per file detail is in section 6.4.
- Alembic config: backend/alembic.ini has no URL; env.py reads settings.database_url and raises if empty; compare_type is on; NullPool in online mode.

Rules
- One head only. Two heads make "alembic upgrade head" fail (ci-cd.yml comment). A merge revision is the fix.
- A migration on a shared server needs SaaS team approval and a backup (ci-cd.yml input text).
- Rollback of code does not roll back the database (rollback.yml header).

Open items
- RISK: duplicate revision ids h8c4e0f2d691 and i9d5f1a3e702 (files named with " copy"). Behaviour in Alembic is [TO CONFIRM]. Reason for the copies is [TO CONFIRM] (b3727de gives none).
- RISK: ci-cd.yml:118 and test_llm_token_pool.py:445 name a head that is not the head. The test is deselected in CI (ci-cd.yml:126).
- [TO CONFIRM] Whether any environment has applied the 38 new files. Nothing here shows it.
- [TO CONFIRM] Whether the SaaS repo still holds the same copies of the shared migrations. Only commit messages say they came from it.

### 6.3 Database roles and grants gaps

Facts
- Roles in docs/db-grants.sql: an owner (today postgres) that runs migrations, and sa_app, used by the running API with row rights only. The main grants are covered in section 4.10.
- Tables created by this app that appear in no GRANT line of backend/docs/db-grants.sql (checked by searching each of the 26 table names): sa_access_items and sa_telephony_providers. Both are used by the code (tenant_modules service, telephony service).
- phone_numbers is read by the code (phone_numbers and tenant_telephony services) and appears in no GRANT line.
- sa_tenant_page_access, sa_auth_sessions, sa_support_tickets and the others are on the full rights list (lines 24-30). sa_profile has SELECT, UPDATE only (line 51). sa_audit_log has SELECT, INSERT only (line 50).
- The grants file says a missing grant shows as "permission denied for table X" on the screen that needs it (section 5).

Rules
- One more GRANT line for every new table, on every server (db-grants.sql section 5).

Open items
- RISK: sa_access_items, sa_telephony_providers and phone_numbers have no GRANT line in docs/db-grants.sql. Whether the servers have them granted another way is [TO CONFIRM].
- [TO CONFIRM] Whether sa_profile needs INSERT. The row is seeded by migration q9c4e6a8b732; the grants give SELECT, UPDATE only.

### 6.4 All migration files (appendix)

Read from the files in backend/alembic/versions on branch dev-parna: 133 files, 131 unique revision ids. Column Origin says if the file is on main or is new on dev-parna. Purpose is the first line of the file docstring. Parent None means the root. A parent in brackets means a merge revision with two parents.

| File | Revision | Parent | Purpose | Origin |
|---|---|---|---|---|
| 0040e4f0bf9a_merge_migration_heads.py | 0040e4f0bf9a | (a5e9c2d7b184, e9b3d6f2a851) | merge migration heads | main |
| 0ddd4f6d7312_add_agent_wizard_fields.py | 0ddd4f6d7312 | 84281ddfc543 | add agent wizard fields | main |
| 284517137ffb_drop_unused_agent_tools_tools_sip_trunks.py | 284517137ffb | a7e2d4f9c153 | drop unused agent_tools tools sip_trunks | main |
| 4f02aafadd32_password_reset_tokens.py | 4f02aafadd32 | f4a9c2e7b153 | password reset tokens | main |
| 601c3634b7b3_merge_guard_mode_and_sa_llm_view_drop_.py | 601c3634b7b3 | (b3f7c1d9a642, f7c2d9a4b618) | merge guard-mode and sa_llm view-drop heads | main |
| 6641fc7290ca_tenants_and_tenant_id.py | 6641fc7290ca | f3d7b1a9c582 | tenants table, default tenant, and tenant_id on every business table | main |
| 8121b65dfe16_tenant_ai_defaults.py | 8121b65dfe16 | w7d3f9b1c485 | tenant_ai_defaults: the LLM, STT and TTS default an Admin chose (Settings > Model & AI Preferences) | new on dev-parna |
| 84281ddfc543_initial_schema.py | 84281ddfc543 | None | initial schema | main |
| 8d3b6f1a4c27_sa_tenant_page_access.py | 8d3b6f1a4c27 | 4f02aafadd32 | sa_tenant_page_access, and page audit actions with a snapshot | main |
| 99b038a9c6c3_page_access_assignments_owner.py | 99b038a9c6c3 | 6641fc7290ca | page access, record assignments, record creator, and the one-super-admin rule | main |
| 9b7dcc0f11e3_add_background_audio_fields.py | 9b7dcc0f11e3 | 0ddd4f6d7312 | add background audio fields | main |
| 9dc7abd37172_rename_knowledge_collections_to_.py | 9dc7abd37172 | 284517137ffb | rename knowledge_collections to knowledge_bases | main |
| a17e5c9d3b60_sa_audit_password_email_actions.py | a17e5c9d3b60 | 8d3b6f1a4c27 | sa_audit_log: allow password_emailed and password_email_failed actions | main |
| a1b7d3f9c024_tools_soft_delete.py | a1b7d3f9c024 | e4c9a7b1d205 | tools: soft delete (deleted_at, removed_at). A tool is never deleted from the database. | new on dev-parna |
| a1d6e3b8c459_lead_temperature.py | a1d6e3b8c459 | f9c5d2a7b348 | Lead temperature (hot / warm / cold) on calls, a per-campaign scoring rubric, and a converted mark. | main |
| a1d7f3b9c254_delivery_detail.py | a1d7f3b9c254 | f6c2e8a4b139 | integration_deliveries.detail: what a successful delivery actually did | main |
| a2c9e6f1d834_agents_deleted_at.py | a2c9e6f1d834 | b3e7f1a92c04 | add agents.deleted_at (soft delete) | main |
| a3c7e9f1d2b4_calls_extracted_data.py | a3c7e9f1d2b4 | f1b8d3c9a742 | calls: add extracted_data (Post-Call Analysis results) | main |
| a3f5e8c1d2b4_agent_caller_silence_timeout.py | a3f5e8c1d2b4 | f19c8a3d7e42 | agents: per-agent caller silence timeout | main |
| a4f1c8e2b937_sa_kb_details.py | a4f1c8e2b937 | cdf0c95d9de3 | sa_kb_details: the Knowledge Base access and upload limits of each tenant | main |
| a5e9c2d7b184_auth_users.py | a5e9c2d7b184 | c3b8e5d1a742 | users, auth_identities, refresh_tokens (login + roles + future Google sign-in) | main |
| a79e0065aef1_merge_guard_mode_and_super_admin_heads.py | a79e0065aef1 | (c8d4e2a7f315, p8b3d5f7a621) | merge guard-mode head (c8d4e2a7f315) and Super Admin head (p8b3d5f7a621) | main |
| a7e2d4f9c153_drop_knowledge_chunks.py | a7e2d4f9c153 | e1f4a9c2b8d3 | drop knowledge_chunks (chunks now live only in Pinecone) | main |
| a8d2f6c4e193_phone_numbers_deleted_at.py | a8d2f6c4e193 | f3c6b8a1d947 | phone_numbers: adds a Telephony recycle bin (deleted_at), where deleting a number today is instant and irreversible | new on dev-parna |
| a9c4e7d2b135_agent_llm_routing_mode.py | a9c4e7d2b135 | f3d7b1a9c582 | agents.llm_routing_mode for blended model routing | main |
| a9d4e7c2b531_integrations.py | a9d4e7c2b531 | f3c7a1d9e824 | add integrations table (real "Connect External" account-level data connections) | main |
| abd46ddcff74_merge_migration_heads.py | abd46ddcff74 | (b2b890864ec8, d4b8e1f6a307) | merge migration heads | main |
| ad6555d6d681_merge_migration_heads.py | ad6555d6d681 | (abd46ddcff74, e2a7c4f9b613) | merge migration heads | main |
| b2b890864ec8_contacts_pii_encrypted_flag.py | b2b890864ec8 | b30c2efd9711 | contacts pii_encrypted flag | main |
| b2c8e4a1d935_consents_retention.py | b2c8e4a1d935 | a1b7d3f9c024 | consents: rename user_consents to consents, add tenant_id and the company's retention choice. | new on dev-parna |
| b30c2efd9711_merge_migration_heads.py | b30c2efd9711 | (a9c4e7d2b135, e87b3bca6200) | merge migration heads | main |
| b3e7f1a92c04_agents_realtime_engine.py | b3e7f1a92c04 | f4c8d2a9b6e1 | add agents.realtime_engine (custom vs livekit call-orchestration engine) | main |
| b3f7c1d9a642_guard_mode_and_tool_requires_confirmation.py | b3f7c1d9a642 | e5a1c8d2f937 | H19: agents.guard_mode and tools.requires_confirmation | main |
| b3f9d1a7c852_sa_llm_registry.py | b3f9d1a7c852 | a17e5c9d3b60 | sa_llm_registry: LLM providers with encrypted key, models, tenant allocations, access view | main |
| b4f6d9e1c3a7_call_session_events.py | b4f6d9e1c3a7 | a3f5e8c1d2b4 | calls: add session_events timeline column | main |
| b5e2a8c1d647_sa_auth_sessions.py | b5e2a8c1d647 | d4b8e1f6a307 | sa_auth_sessions | main |
| b6f3a9d2e758_sa_support_tickets.py | b6f3a9d2e758 | b5e2a8c1d647 | sa_support_tickets | main |
| b7d4f8e2a1c9_agent_versions.py | b7d4f8e2a1c9 | a3c7e9f1d2b4 | add agent_versions (real publish/rollback history) | main |
| b7e3f6a1c284_agents_delivery_style.py | b7e3f6a1c284 | a9d4e7c2b531 | add agents.formality_level / assertiveness_level / verbosity_level (Delivery Style) | main |
| b9e4c7a1d352_developer_api_keys_mcp.py | b9e4c7a1d352 | a1d7f3b9c254 | Developers section: API keys, API/MCP audit log, developer settings | main |
| c1a4e9f2b6d3_add_scheduled_calls.py | c1a4e9f2b6d3 | 9b7dcc0f11e3 | add scheduled_calls | main |
| c2f8a5d9b163_tighten_endpointing_defaults.py | c2f8a5d9b163 | b7e3f6a1c284 | tighten agents endpointing defaults + backfill all existing agents (platform-wide latency fix) | main |
| c3a9f1d7b246_user_consents.py | c3a9f1d7b246 | 0040e4f0bf9a | user consents (business-user agreement) | main |
| c3b8e5d1a742_agents_thinking_phrases.py | c3b8e5d1a742 | a1d6e3b8c459 | add agents.thinking_phrases_enabled / thinking_phrases_custom | main |
| c3d9f5b2e146_consents_retention_proof.py | c3d9f5b2e146 | b2c8e4a1d935 | consents: the proof of who gave or withdrew the Retention consent, one column per box. | new on dev-parna |
| c4f8a2d6e913_mcp_connections.py | c4f8a2d6e913 | b9e4c7a1d352 | Named MCP connections: each has its own token hash and allowed tool groups. | main |
| c5a8e2f4b916_playground_sessions.py | c5a8e2f4b916 | b4f6d9e1c3a7 | add playground_sessions (persist Test Agent text-chat conversations) | main |
| c5e8a1d3f742_tenant_storage_settings.py | c5e8a1d3f742 | b30c2efd9711 | per-tenant storage settings and consent (Settings > Database Setup) | main |
| c5f1a7d93e28_pages_sub_pages_access_level.py | c5f1a7d93e28 | b30c2efd9711 | pages and sub_pages catalogue, and an access level on user_page_access | main |
| c7d3e9a5f210_add_tools.py | c7d3e9a5f210 | a2c9e6f1d834 | add tools table and agents.tool_configs | main |
| c7dc51b31bec_merge_do_not_call_and_guard_mode_heads.py | c7dc51b31bec | (a79e0065aef1, d7b3f9a2c418) | merge do-not-call head (d7b3f9a2c418) and the guard-mode / Super Admin head (a79e0065aef1) | main |
| c8d1f4a7e925_sa_audit_log.py | c8d1f4a7e925 | ad6555d6d681 | sa_audit_log | main |
| c8d4e2a7f315_guard_mode_default_on.py | c8d4e2a7f315 | 601c3634b7b3 | H19: new agents start with guard_mode 'on' | main |
| c9a4e2d7f136_sa_llm_key_status.py | c9a4e2d7f136 | b3f9d1a7c852 | sa_llm_providers.key_status: remember what the last check said about the stored key | main |
| c9f1a2b3d4e5_contacts_email_and_optional_client.py | c9f1a2b3d4e5 | c1a4e9f2b6d3 | contacts: add email, make client optional | main |
| cdf0c95d9de3_merge_dynamics_lexicon_and_do_not_call_heads.py | cdf0c95d9de3 | (c7dc51b31bec, d9e5f3b8a426) | merge dynamics-lexicon head (d9e5f3b8a426) and the do-not-call / Super Admin head (c7dc51b31bec) | main |
| d2e5f7a8b9c0_agent_dynamic_endpointing.py | d2e5f7a8b9c0 | c9f1a2b3d4e5 | agents: dynamic endpointing fields | main |
| d3a9c5e7b214_phone_numbers_provider.py | d3a9c5e7b214 | c2f8a5d9b163 | add phone_numbers.provider (which carrier a bought number came from) | main |
| d3e7b1f5a924_sa_llm_delete_audit_actions.py | d3e7b1f5a924 | c9a4e2d7f136 | sa_audit_log: allow the hard delete actions of the LLM registry | main |
| d4b8e1f6a307_drop_tenant_id_defaults.py | d4b8e1f6a307 | c5f1a7d93e28 | drop the default tenant from every tenant_id column | main |
| d4b8e2a6c915_users_subscribed.py | d4b8e2a6c915 | c3a9f1d7b246 | users.subscribed (dashboard access switch) | main |
| d4e0a6c3f257_app_audit_log.py | d4e0a6c3f257 | c3d9f5b2e146 | app_audit_log: the application audit record, append-only and tamper-evident, one chain per company | new on dev-parna |
| d5a9c2e7b184_agents_spoken_style.py | d5a9c2e7b184 | c3b8e5d1a742 | add agents.spoken_style_enabled | main |
| d7a3b9e5c120_support_tickets.py | d7a3b9e5c120 | c4f8a2d6e913 | Customer Support tickets: tickets, comments, attachments, activity events. | main |
| d7b3f9a2c418_do_not_call_numbers.py | d7b3f9a2c418 | c5e8a1d3f742 | do-not-call list for the dial gateway | main |
| d7f3a9c2e851_bulk_call_from_csv.py | d7f3a9c2e851 | c5a8e2f4b916 | add ad-hoc caller name/phone to calls + scheduled_calls (Bulk Call from CSV) | main |
| d8a3f6c1e4b7_calls_vobiz_call_uuid.py | d8a3f6c1e4b7 | b7d4f8e2a1c9 | add calls.vobiz_call_uuid (needed to hang up a call programmatically) | main |
| d8f2a4c1e930_add_phone_numbers.py | d8f2a4c1e930 | c7d3e9a5f210 | add phone_numbers table (inbound calling) | main |
| d9e5f3b8a426_dynamics_lexicon.py | d9e5f3b8a426 | c8d4e2a7f315 | H17 dynamics_lexicon: per-tenant, versioned pronunciation lexicon | main |
| e1f4a9c2b8d3_knowledge_chunks_content_nullable.py | e1f4a9c2b8d3 | d8a3f6c1e4b7 | make knowledge_chunks.content nullable (content/embedding now live in Pinecone) | main |
| e2a7c4f9b315_recycle_bin_settings.py | e2a7c4f9b315 | g7b3d9e1c580 | recycle bin settings: per-tenant on/off switch for whether deleting an agent, a telephony number, a tool, a | new on dev-parna |
| e2a7c4f9b613_tenants_gstin.py | e2a7c4f9b613 | b6f3a9d2e758 | tenants.gstin: the company's GST number, unique when present | main |
| e4a7c1b8f206_agent_builder_reference_fields.py | e4a7c1b8f206 | d2e5f7a8b9c0 | agents: builder tab fields (voice advanced config, transfers, tools, analytics) | main |
| e4b7f2c9a105_add_phone_number_call_type.py | e4b7f2c9a105 | d8f2a4c1e930 | add phone_numbers.call_type (inbound/outbound/both) | main |
| e4c9a7b1d205_leads_and_follow_up.py | e4c9a7b1d205 | k3f8a2c9d716 | leads (CRM cards), lead activities, and automatic follow-up settings on campaigns | new on dev-parna |
| e5a1c8d2f937_sa_llm_model_url.py | e5a1c8d2f937 | d3e7b1f5a924 | sa_llm_models.api_base_url: the URL belongs to the model, not the provider | main |
| e5b1d7f3a928_integration_events.py | e5b1d7f3a928 | d3a9c5e7b214 | integration event delivery: per-integration event settings + integration_deliveries outbox | main |
| e5f1b7d4a368_consents_storage_choice.py | e5f1b7d4a368 | d4e0a6c3f257 | consents: the company's storage choice (Settings > Database Setup), NULL until an Admin chooses | new on dev-parna |
| e7a2c9d4b861_call_context_custom_fields.py | e7a2c9d4b861 | d4b8e2a6c915 | call context: custom fields for {{context.<key>}} prompt placeholders and Tool call data | main |
| e87b3bca6200_remove_super_admin_role.py | e87b3bca6200 | 99b038a9c6c3 | remove the Super Admin role: this application has only Admin and User | main |
| e8b2f4a1c963_regression_testing.py | e8b2f4a1c963 | d7f3a9c2e851 | add regression_scenarios, regression_runs, regression_run_results (real Regression Tests) | main |
| e8b4c1f6a237_campaigns.py | e8b4c1f6a237 | d7a3b9e5c120 | Outbound campaigns: campaigns, per-contact progress, and campaign links on calls. | main |
| e9b3d6f2a851_agents_expressive_voice.py | e9b3d6f2a851 | d5a9c2e7b184 | add agents.expressive_enabled / tts_style_note | main |
| f19c8a3d7e42_add_agent_routing_rules.py | f19c8a3d7e42 | e4b7f2c9a105 | add agent_routing_rules (replaces phone_numbers.agent_id/call_type as the live model) | main |
| f1b8d3c9a742_agents_optional_client.py | f1b8d3c9a742 | e4a7c1b8f206 | agents: make client optional | main |
| f3c6b8a1d947_contact_delete_keeps_history.py | f3c6b8a1d947 | e2a7c4f9b315 | contacts: deleting a contact for good (the Contacts recycle bin's "Delete permanently") keeps its calls and | new on dev-parna |
| f3c7a1d9e824_evaluations.py | f3c7a1d9e824 | e8b2f4a1c963 | add evaluators table, calls.evaluation_result, real agents.default_evaluator_id FK | main |
| f3d7b1a9c582_api_idempotency_keys.py | f3d7b1a9c582 | e7a2c9d4b861 | api idempotency keys for POST /api/v1/calls | main |
| f4a9c2e7b153_merge_tenant_storage_and_sa_audit_heads.py | f4a9c2e7b153 | (c5e8a1d3f742, c8d1f4a7e925) | merge tenant storage settings and Super Admin audit heads; drop the default tenant on the two storage tables | main |
| f4c8d2a9b6e1_agents_tts_voice_ids.py | f4c8d2a9b6e1 | 9dc7abd37172 | add agents.tts_primary_voice_id / tts_fallback_voice_id (specific voice within a vendor) | main |
| f6a2c8d0b479_agent_delete_keeps_history.py | f6a2c8d0b479 | e5f1b7d4a368 | agents: deleting an agent for good keeps its calls, campaigns and test chats (the agent link becomes empty) | new on dev-parna |
| f6c2e8a4b139_integration_connectors.py | f6c2e8a4b139 | e5b1d7f3a928 | integration connectors: kind + non-secret config + encrypted credentials | main |
| f7c2d9a4b618_sa_llm_drop_access_view.py | f7c2d9a4b618 | e5a1c8d2f937 | drop the view sa_llm_tenant_available_models and the function sa_llm_can_use_model | main |
| f9c5d2a7b348_campaign_csv_audience.py | f9c5d2a7b348 | e8b4c1f6a237 | Campaigns can start from an uploaded CSV that is kept only inside the campaign (never added to Contacts). | main |
| g7b3d9e1c580_sa_tenant_agent_config_limits_100.py | g7b3d9e1c580 | f6a2c8d0b479 | sa_tenant_agent_config: versions per agent up to 100, new defaults of 50 agents and 50 versions | new on dev-parna |
| g8d3e1b5c029_sa_stt_registry.py | g8d3e1b5c029 | f7c2d9a4b618 | sa_stt_registry: STT providers with encrypted credentials, STT models, and which tenant may use which model | main |
| h8c4e0f2d691_calls_recording_storage copy.py | h8c4e0f2d691 | a8d2f6c4e193 | calls.recording_storage: which bucket holds a call's recording file | new on dev-parna |
| h8c4e0f2d691_calls_recording_storage.py | h8c4e0f2d691 | a8d2f6c4e193 | calls.recording_storage: which bucket holds a call's recording file | new on dev-parna |
| h9e4f2c6d130_sa_stt_model_url_required.py | h9e4f2c6d130 | g8d3e1b5c029 | sa_stt_models: the API URL of a model is compulsory | main |
| i1f5a3c7e842_sa_stt_simple_save.py | i1f5a3c7e842 | h9e4f2c6d130 | sa_stt_models: the API URL is optional again (STT is saved without any provider check) | main |
| i9d5f1a3e702_sa_tenant_data_retention copy.py | i9d5f1a3e702 | h8c4e0f2d691 | sa_tenant_data_retention: how many days each tenant's data is kept | new on dev-parna |
| i9d5f1a3e702_sa_tenant_data_retention.py | i9d5f1a3e702 | h8c4e0f2d691 | sa_tenant_data_retention: how many days each tenant's data is kept | new on dev-parna |
| j0e6a2b4c813_sa_tenant_data_retention_one_day.py | j0e6a2b4c813 | i9d5f1a3e702 | sa_tenant_data_retention: allow 1 day as the lowest value | new on dev-parna |
| j2a6b4d8f953_sa_stt_provider_versions.py | j2a6b4d8f953 | i1f5a3c7e842 | sa_stt_provider_versions: Provider > Version > Models, and the provider code is dropped | main |
| k1f7b3c5d924_add_test_admin_role.py | k1f7b3c5d924 | j0e6a2b4c813 | users: add the test_admin role alongside admin and user | new on dev-parna |
| k3b7c5e9a064_sa_tts_registry.py | k3b7c5e9a064 | j2a6b4d8f953 | sa_tts_registry: TTS providers, provider versions, models, and which tenant may use which model | main |
| k3f8a2c9d716_knowledge_bases_recycle_bin.py | k3f8a2c9d716 | y9f5b1d3e847 | knowledge_bases: recycle bin (two-layer soft delete) | new on dev-parna |
| k5a9c1e3b748_calls_retention_pending_index.py | k5a9c1e3b748 | k1f7b3c5d924 | calls: partial index for the data retention job | new on dev-parna |
| l2c8e4a0f957_sa_telephony_concurrent_calls.py | l2c8e4a0f957 | n2b6d4f8a913 | sa_telephony_providers: concurrent_calls, how many calls a carrier may run at once | new on dev-parna |
| l4c8d6f0b175_sa_stt_tts_drop_unused_columns.py | l4c8d6f0b175 | k3b7c5e9a064 | sa_stt and sa_tts tables: drop the columns the app no longer uses | main |
| m3d9f5b1c068_sa_telephony_cred_viewed_audit.py | m3d9f5b1c068 | l2c8e4a0f957 | sa_audit_log: allow the action telephony_cred_viewed | new on dev-parna |
| m5d9e7a1c286_sa_stt_tts_provider_balance.py | m5d9e7a1c286 | l4c8d6f0b175 | sa_stt_providers, sa_tts_providers: the account balance the Super Admin types for each provider | main |
| n2b6d4f8a913_sa_telephony_providers.py | n2b6d4f8a913 | k5a9c1e3b748 | sa_telephony_providers: carrier credentials for Buy Phone Numbers, managed by the Super Admin | new on dev-parna |
| n6e0f8b2d397_sa_tenant_llm_provider_allocations.py | n6e0f8b2d397 | m5d9e7a1c286 | sa_tenant_llm_provider_allocations: give a provider to a tenant first, then its models; the token limit lives here | main |
| o3c7e5a9f024_phone_number_purchase_details.py | o3c7e5a9f024 | m3d9f5b1c068 | phone_numbers: carrier reference, purchase price and purchase timestamp | new on dev-parna |
| o7f1a9c3e408_sa_tenant_speech_provider_allocations.py | o7f1a9c3e408 | n6e0f8b2d397 | sa_tenant_stt_provider_allocations, sa_tenant_tts_provider_allocations: give a speech provider to a tenant first, with an amount in the prov | main |
| p4d8f6b2a135_phone_numbers_provider_id.py | p4d8f6b2a135 | o3c7e5a9f024 | phone_numbers.provider_id: the Super Admin's carrier row a number belongs to | new on dev-parna |
| p8b3d5f7a621_sa_audit_log_iso.py | p8b3d5f7a621 | o7f1a9c3e408 | sa_audit_log: ISO/IEC 27001 style audit record, append-only and tamper-evident | main |
| q5e9a7c3b246_sa_tenant_concurrent_calls.py | q5e9a7c3b246 | p4d8f6b2a135 | sa_tenant_concurrent_calls: how many concurrent calls each tenant may run on each telephony carrier | new on dev-parna |
| q9c4e6a8b730_sa_llm_provider_token_limit.py | q9c4e6a8b730 | p8b3d5f7a621 | sa_llm_providers.token_limit: one token limit for each LLM provider, set in Settings, shared by all the provider's models | main |
| q9c4e6a8b732_sa_profile.py | q9c4e6a8b732 | r1d7f3a9c850 | sa_profile: the Super Admin's own profile details | new on dev-parna |
| r1d7f3a9c850_merge_kb_and_token_limit_heads.py | r1d7f3a9c850 | (a4f1c8e2b937, q9c4e6a8b730) | merge: the knowledge base revision (a4f1c8e2b937) and the token limit revision (q9c4e6a8b730) into one head | main |
| s2e8b4d6f071_sa_support_tickets_rebuild.py | s2e8b4d6f071 | s3f9b5d7c041 | sa_support_tickets rebuilt for tickets raised by tenant admins | new on dev-parna |
| s3f9b5d7c041_sa_auth_sessions_device.py | s3f9b5d7c041 | q9c4e6a8b732 | sa_auth_sessions: remember the browser and IP address of each sign-in | new on dev-parna |
| t3a9c1e5b742_support_on_admin_tables.py | t3a9c1e5b742 | s2e8b4d6f071 | Support tickets: the Super Admin works on the admin ticket tables (additive changes only) | new on dev-parna |
| t5b1d7f9a263_sa_tenant_agent_config.py | t5b1d7f9a263 | s2e8b4d6f071 | sa_tenant_agent_config: the Agent Config limits of each tenant | new on dev-parna |
| u4b0d2f6c853_sa_support_tickets_overlay.py | u4b0d2f6c853 | t3a9c1e5b742 | sa_support_tickets becomes the Super Admin overlay on an admin ticket | new on dev-parna |
| v6c2e8a0d374_merge_agent_config_and_support_tickets.py | v6c2e8a0d374 | (t5b1d7f9a263, u4b0d2f6c853) | merge: the tenant agent config revision (t5b1d7f9a263) and the support tickets overlay revision (u4b0d2f6c853) into one head | new on dev-parna |
| w7d3f9b1c485_call_usage_tables.py | w7d3f9b1c485 | v6c2e8a0d374 | call_usage and call_usage_items: stored per-call LLM, STT and TTS consumption, plus who placed a call | new on dev-parna |
| x8e4a0c2d596f_drop_tenant_ai_defaults.py | x8e4a0c2d596f | z0a6c2e4f718 | drop tenant_ai_defaults: Settings > Model & AI Preferences is read only, so nothing saves a default any more | new on dev-parna |
| y9f5b1d3e607_sa_access_items_and_caps.py | y9f5b1d3e607 | 8121b65dfe16 | sa_access_items and sa_tenant_access_caps: the tabs and buttons of a sub-page, and the View caps the Super Admin sets on them | new on dev-parna |
| y9f5b1d3e847_support_tickets_check_values.py | y9f5b1d3e847 | x8e4a0c2d596f | support_tickets: CHECK constraints on category, priority and status | new on dev-parna |
| z0a6c2e4f718_sa_access_items_agent_studio.py | z0a6c2e4f718 | y9f5b1d3e607 | sa_access_items: the buttons of the Tools, Knowledge Base and Regression Tests sub-pages, and three more under Agents | new on dev-parna |

## 7. Testing

### 7.1 Backend tests

Facts
- Test files: 51 in backend/tests (files named test_ followed by a name), plus conftest.py and __init__.py. Test functions (lines containing "def test_"): 1077. Parametrised tests run more cases than functions.
- Tools: pytest 8.3.4, httpx 0.28.1, pgserver >=0.1.4,<1 (backend/requirements-dev.txt). No pytest.ini, pyproject.toml, setup.cfg or tox.ini exists. Command from backend/: python -m pytest tests -q.
- Database for tests: a real throwaway PostgreSQL started by the pgserver package. SQLite is not used: the schema needs gen_random_uuid(), JSONB, bytea checks, a view and an SQL function (conftest.py docstring). If pgserver is missing, pytest.importorskip skips every test (conftest.py:27).
- How the database is built (conftest.py): fixture pg_server (session scope) starts pgserver in a temp folder. Fixture make_database converts the server URI to the psycopg 3 driver, runs CREATE DATABASE "<prefix>_<10 hex>" on an AUTOCOMMIT engine, and builds the engine URL with sqlalchemy make_url(...).set(database=name) (line 193; comment: on Linux pgserver returns a socket address). It then runs the PRE_STATE SQL (line 103): stand-in tables for what the SaaS side owns (tenants, users, pages, sub_pages with seed rows, support_tickets and three child tables, sa_audit_log in its older shape, phone_numbers in its shape after p4d8f6b2a135). It then runs upgrade() of a fixed list of migration files, loaded with importlib and executed through Alembic Operations and MigrationContext (run_migration, line 161). It does not use the alembic command and does not run the full chain.
- Migrations run in tests: 31 files. MIGRATIONS (16, line 31): b3f9d1a7c852, c9a4e2d7f136, d3e7b1f5a924, e5a1c8d2f937, f7c2d9a4b618, g8d3e1b5c029, h9e4f2c6d130, i1f5a3c7e842, j2a6b4d8f953, k3b7c5e9a064, l4c8d6f0b175, m5d9e7a1c286, n6e0f8b2d397, o7f1a9c3e408, p8b3d5f7a621, q9c4e6a8b730. LATER_MIGRATIONS (15, line 50): a4f1c8e2b937, r1d7f3a9c850, s2e8b4d6f071, t3a9c1e5b742, u4b0d2f6c853, t5b1d7f9a263, y9f5b1d3e607, z0a6c2e4f718, g7b3d9e1c580, i9d5f1a3e702 (the original, not the copy), j0e6a2b4c813, n2b6d4f8a913, l2c8e4a0f957, m3d9f5b1c068, q5e9a7c3b246.
- Not in the test list: all tenant side migrations, and these sa_ ones: q9c4e6a8b732 (sa_profile), s3f9b5d7c041, 8d3b6f1a4c27, b5e2a8c1d647, a17e5c9d3b60, c8d1f4a7e925.
- Autouse fixtures: clean (truncates the sa_ allocation, model, support and audit tables and tenants before each test, and re-seeds 9 STT providers, 9 TTS providers, 5 LLM providers and 4 telephony carriers); no_refusal_rows; master_key (test keys for LLM, PII and telephony). The audit table triggers are switched off for the truncate only.
- Counts per file:

| Test file | def test_ count |
|---|---|
| test_setup.py | 65 |
| test_api.py | 43 |
| test_tts_versions.py | 40 |
| test_stt_versions.py | 40 |
| test_tenant_access_levels.py | 38 |
| test_telephony_providers.py | 37 |
| test_tts_provider_allocations.py | 36 |
| test_tts_access.py | 36 |
| test_support_tickets.py | 36 |
| test_stt_provider_allocations.py | 36 |
| test_stt_access.py | 36 |
| test_llm_provider_allocations.py | 31 |
| test_llm_token_pool.py | 28 |
| test_tts_setup.py | 27 |
| test_stt_setup.py | 27 |
| test_setup_edges.py | 27 |
| test_audit_api.py | 27 |
| test_tenant_data_retention.py | 24 |
| test_stt_schema_and_routes.py | 24 |
| test_tenant_telephony.py | 22 |
| test_audit_log_protection.py | 22 |
| test_tts_save_changes.py | 21 |
| test_stt_save_changes.py | 21 |
| test_tenant_config.py | 20 |
| test_delete.py | 20 |
| test_audit_requests.py | 20 |
| test_tts_schema_and_routes.py | 18 |
| test_kb_settings.py | 18 |
| test_tenant_models.py | 17 |
| test_firewall.py | 17 |
| test_tts_credentials.py | 16 |
| test_stt_credentials.py | 16 |
| test_key_status.py | 16 |
| test_provider_balance.py | 15 |
| test_access_rule.py | 15 |
| test_tts_models.py | 13 |
| test_stt_models.py | 13 |
| test_model_url_migration.py | 12 |
| test_firebase_password_sync.py | 11 |
| test_tts_frontend_contract.py | 10 |
| test_stt_frontend_contract.py | 10 |
| test_drop_view_migration.py | 9 |
| test_crypto.py | 9 |
| test_profile.py | 8 |
| test_phone_numbers.py | 8 |
| test_tts_isolation.py | 5 |
| test_migration.py | 5 |
| test_llm_frontend_contract.py | 5 |
| test_audit_coverage.py | 5 |
| test_tts_model_based.py | 1 |
| test_stt_model_based.py | 1 |
| Total (51 files) | 1077 |

- Changed on dev-parna against main (backend/tests): 15 files, 2943 insertions, 18 deletions. conftest.py, test_audit_coverage.py, test_kb_settings.py, test_llm_token_pool.py, test_stt_schema_and_routes.py and test_tts_schema_and_routes.py are modified. test_firebase_password_sync.py, test_phone_numbers.py, test_profile.py, test_support_tickets.py, test_telephony_providers.py, test_tenant_access_levels.py, test_tenant_config.py, test_tenant_data_retention.py and test_tenant_telephony.py are added.
- Tests I cannot trust, with the reason read from the files:
  - tests/test_llm_token_pool.py::test_the_repo_has_one_alembic_head_after_the_merge (line 436) asserts head r1d7f3a9c850 (line 445). Computed head is q5e9a7c3b246. The test is stale. It is deselected in CI.
  - tests/test_audit_coverage.py::test_every_route_that_changes_data_is_in_the_manifest_and_nothing_extra_is (line 99). The code has 69 decorated mutating routes (grep of @router.post, put, patch, delete in each router.py under app/modules) and the MANIFEST has 66 entries (34 written out, 32 generated for stt and tts). Three routes have no entry: DELETE /api/auth/sessions/{session_id} (auth/router.py:111), POST /api/auth/sessions/sign-out-others (auth/router.py:120), PATCH /api/profile (profile/router.py:50). By reading, the test fails if run. It is deselected in CI. Meaning: these three actions are not in the audit manifest, and the CI comment says they are not in the audit log yet.
  - The other 4 audit related deselected tests (test_audit_api, test_audit_log_protection, test_stt_schema_and_routes, test_tts_schema_and_routes) are named in ci-cd.yml:127, 129, 130 and 131. Why each fails today was not checked.
  - The 7 support ticket deselect ids that no longer match any test (3.3). Coverage of the support module cannot be inferred from the deselect list.
  - Any test that depends on the full chain, since the test database uses stand-in SQL and 31 chosen migrations (see above). A migration not in the list is not exercised by these tests.
- test_migration.py, test_model_url_migration.py and test_drop_view_migration.py exist (5, 12 and 9 test functions). What they cover was not read in full.

Rules
- Tests run only against the throwaway database, never the shared one (conftest docstring).
- A new route that changes data needs an entry in the audit MANIFEST (test_audit_coverage.py header, line 3).

Open items
- RISK: three data changing routes (session delete, sign out others, profile edit) are outside the audit manifest. Files: backend/tests/test_audit_coverage.py:22-64; backend/app/modules/auth/router.py:111 and 120; backend/app/modules/profile/router.py:50.
- RISK: head test names a head that is not the head (test_llm_token_pool.py:445).
- RISK: the test chain does not run every migration, so a faulty tenant side or later migration would pass these tests.
- [TO CONFIRM] That the 14 deselected tests still fail. Not run.
- [TO CONFIRM] That the 1077 functions pass. Not run.

### 7.2 Frontend tests

Facts
- Folder frontend/tests: 13 .cjs files and 1 JSON file (provider-name-vectors.json). Runner: node --test (package.json script test). CI runs npm test (ci-cd.yml step "Test frontend").
- Lines matching test( or it( at line start, per file: audit-view 12, llm-limits-view 13, llm-token-limit 7, modules-levels 13, profile-empty 3, provider-balance 8, speech-limits-view 9, stt-view 41, telephony-credentials 8, telephony-page 4, tenant-retention 6, tenant-telephony 6, tts-view 41. Sum 171. This is a pattern count and can differ from the runner count.
- Detail on what these tests cover is in section 5.16.

Rules
- Lint runs in CI but does not block (ci-cd.yml:72).

Open items
- [TO CONFIRM] The runner count of frontend tests and their result. Not run.

### 7.3 What was not run

Facts
- No test was run while writing this PRD. No backend test, no frontend test, no lint, no build.
- No environment with the dependencies was available: the alembic package is not installed on the machine used, and pgserver, pytest and the frontend node_modules were not used.
- The alembic command was not run. The head and the graph in 6.2 come from reading revision and down_revision in the files.
- No database was touched. No migration was applied. No server was started. No workflow was triggered.
- Real .env files were not read.
- Counts come from grep (def test_, @router decorators) and from git commands. Pass or fail statements in this PRD are quotes from commit messages and comments with their dates, not results of this work.

Open items
- [TO CONFIRM] Current CI status on main and dev.
- [TO CONFIRM] Current applied revision on each database. Needs "alembic current" with the owner URL.

## 8. Open items and risks

### 8.1 Findings that cut across modules

These were checked while this document was put together. Each is also in the section named in the last column.

| No | Finding | Evidence | Section |
|---|---|---|---|
| 1 | The audit coverage test has no entry for 3 routes: DELETE /api/auth/sessions/{session_id}, POST /api/auth/sessions/sign-out-others and PATCH /api/profile. By reading the code, tests/test_audit_coverage.py fails on them. The test was not run. Commit 5b6f50a added those routes and touched no test file. | tests/test_audit_coverage.py has no match for sessions or api/profile; a source scan found the 3 routes among the data-changing routes | 5.1, 5.2, 7.1 |
| 2 | Support ticket chat text and S3 file keys are stored as plain text. The encryption added by commit c8addf8 is not used by the support module now. The crypto helpers have no caller in app code. | backend/app/modules/support/store.py line 13; commit 7a0db49 | 5.15 |
| 3 | Two migration files with the word copy in the name reuse the revision ids h8c4e0f2d691 and i9d5f1a3e702. Added by commit b3727de. They are identical to the originals. How Alembic treats a repeated revision id was not run. | backend/alembic/versions; git commits 9669a66 and b3727de | 6.2, 6.4, Part 2 (2.4) |
| 4 | Stale head references. The head computed from the files is q5e9a7c3b246. tests/test_llm_token_pool.py line 445 asserts head r1d7f3a9c850, so by reading it that test fails today. A comment in ci-cd.yml line 118 names a third head, s2e8b4d6f071. | backend/tests/test_llm_token_pool.py, .github/workflows/ci-cd.yml | 6.2, 7.1 |
| 5 | The access token is not checked against the session table. After logout or sign-out of other devices, an access token stays valid until it expires (default 10 minutes). | backend/app/core/deps.py, security.py | 4.3, 5.1 |
| 6 | The first save of the Profile page inserts a row in sa_profile, and docs/db-grants.sql grants the app user SELECT and UPDATE only on that table. The first save may be refused by the database. Not proven. | backend/docs/db-grants.sql line 51; backend/app/modules/profile/router.py | 5.2, 6.3 |
| 7 | Three tables used by the code appear in no GRANT line of docs/db-grants.sql: sa_access_items, sa_telephony_providers and phone_numbers. | backend/docs/db-grants.sql | 4.10, 6.3 |
| 8 | Seven settings are read by the code and missing from backend/.env.example: TRUST_PROXY_HEADERS, PII_ENCRYPTION_MASTER_KEY, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET, AWS_REGION and APP_VERSION. | backend/app/core/config.py, backend/.env.example | 3.4 |
| 9 | CI deselects 14 backend tests. Only 1 of the 8 support ticket ids still exists in tests/test_support_tickets.py. A push to dev-parna triggers no workflow, because push triggers are main and dev. | commit c810ec1, commit 1280751, .github/workflows/ci-cd.yml | 3.3 |
| 10 | Enforcement is outside this repository. The registry, allocation, caps, retention, Knowledge Base, Agent Config and concurrent call modules store values. Nothing in this repository proves that the tenant application reads and obeys them. | comments and docs in the modules | 5.4 to 5.13 |
| 11 | Several screens show sample data. The Tools tab of Agent Config is MOCK. Revenue, platform calls and LLM token KPIs show a zero state. Used and Available on the Credits and Usage page use sample usage. | frontend/app/pages | 5.16 |
| 12 | The profile photo route has no authentication check and writes one global file. | frontend/app/profile-photo | 5.16 |

### 8.2 RISK register

Every item marked RISK in the sections above, in section order. 56 items. The section number points to the full context.

| No | Section | Risk |
|---|---|---|
| 1 | 3.2 | RISK: the /health route does not test the database (deploy.yml health check comment), so a deploy can pass with a broken database connection. |
| 2 | 3.3 | RISK: backend tests run in CI with 14 tests removed. The audit manifest test and the head test are among them (ci-cd.yml:126-129). |
| 3 | 3.3 | RISK: 7 deselect ids match no test, so they remove nothing (my understanding of pytest: an id that matches nothing is ignored without error) [TO CONFIRM]. |
| 4 | 3.3 | RISK: lint failures do not block the build (ci-cd.yml:72). The comment counts 45 errors as of 2026-12-02. |
| 5 | 3.3 | RISK: the "single head" step counts lines containing "(head)". Behaviour with the duplicate revision ids is [TO CONFIRM] (6.2). |
| 6 | 3.4 | RISK: a new environment built from .env.example alone lacks the 7 names above. Support ticket attachments and chat need the AWS and PII names (config.py comments). Whether the code fails or skips when they are empty is [TO CONFIRM]. |
| 7 | 4.3 | decode_access_token does not call validate_settings. With an empty JWT_SECRET_KEY, verification would use an empty key. Token creation is blocked by validate_settings in that case. RISK. |
| 8 | 4.3 | No rate limit, lockout or failed-sign-in log exists in the auth code. RISK. |
| 9 | 4.10 | RISK: access tokens outlive logout and sign-out until expiry (app/core/deps.py, app/core/security.py). |
| 10 | 4.10 | RISK: no rate limit or lockout on POST /api/auth/login (app/modules/auth/router.py, service.py). |
| 11 | 4.10 | RISK: decode_access_token does not call validate_settings (app/core/security.py). |
| 12 | 4.10 | RISK: the interactive docs /docs and /redoc are always on (app/main.py). |
| 13 | 4.10 | RISK: sa_profile has only SELECT and UPDATE for sa_app in docs/db-grants.sql, while the first profile save inserts a row (see 5.2). |
| 14 | 5.1 | RISK: the auth module has no direct tests (backend/tests). |
| 15 | 5.1 | RISK: sign-out does not end issued access tokens (app/core/deps.py). |
| 16 | 5.1 | RISK: no rate limit or lockout (app/modules/auth/router.py). |
| 17 | 5.1 | RISK: the sessions routes DELETE /api/auth/sessions/{session_id} and POST /api/auth/sessions/sign-out-others are not in the MANIFEST of tests/test_audit_coverage.py. By reading the code, the manifest test (line 99) and the exempt-routes test (line 119) should fail for them. Not run. |
| 18 | 5.2 | RISK: docs/db-grants.sql grants sa_app only SELECT and UPDATE on sa_profile. The first save does an INSERT (app/modules/profile/router.py lines 58 to 69). The database may refuse it. Not proven, no database was touched. |
| 19 | 5.2 | RISK: PATCH /api/profile is not in the MANIFEST of tests/test_audit_coverage.py. By reading the code, the manifest test (line 99) should fail for it. Not run. |
| 20 | 5.3 | RISK: the plain password is sent by email and returned in the reply (by design in code comments). It depends on Mailtrap and on the Cache-Control headers. |
| 21 | 5.3 | RISK: sa_app needs SELECT on auth_identities. Without it the Firebase lookup fails and the outcome is "failed" (comment in app/modules/tenants/service.py). |
| 22 | 5.4 | RISK: a refused PUT is filed by the middleware under category tenant, while a successful save is filed under allocation (app/core/audit_context.py, route rule order). |
| 23 | 5.5 | RISK: the manifest test in tests/test_audit_coverage.py has no entry for PATCH /api/profile, DELETE /api/auth/sessions/{session_id} and POST /api/auth/sessions/sign-out-others. By reading the code it should fail. Not run. |
| 24 | 5.5 | RISK: the app user can add rows but a table owner can still disable the triggers. Only the hash chain and verify detect that (migration p8b3d5f7a621 docstring). |
| 25 | 5.6 | RISK credit_available_status is stored and shown only. A 429 sets exhausted and nothing blocks use (models.py docstring, access.py lines 14 and 15). |
| 26 | 5.6 | RISK validators.py docstring: the host is resolved twice (here and in the HTTP client), so a hostile DNS server could answer differently. Marked "[TO CONFIRM]" in the code as accepted for now. |
| 27 | 5.7 | RISK sa_tenant_llm_allocations.token_limit is documented as not used (models.py), yet the create route requires it and the replies return it. No consumer was found in backend. |
| 28 | 5.7 | RISK create_allocation does not check a suspended tenant and does not apply the pool rule (service.py, create_allocation). |
| 29 | 5.9 | RISK sa_access_items has no GRANT line in docs/db-grants.sql, but the module reads it on every GET and PUT (load_catalogue in app/modules/tenant_modules/catalogue.py). Whether sa_app can read it on a server is [TO CONFIRM]. |
| 30 | 5.9 | RISK A save needs a tenant admin user even to change only a level (409 otherwise). |
| 31 | 5.10 | RISK: the database does not enforce that a model's version belongs to the model's provider. Only code does (stt/models.py L123, stt/setup.py L57-61). |
| 32 | 5.10 | RISK: the placeholder "no model provided" is a real row in sa_stt_models that a tenant can be given. Whether it is ever switched on in practice is [TO CONFIRM] (stt/setup.py L147-160). |
| 33 | 5.10 | RISK: the balance and the "left" figure are typed numbers and a computed difference. No usage is metered or deducted (stt/models.py L139-140). |
| 34 | 5.11 | RISK: same placeholder, balance and version-provider risks as 5.10. |
| 35 | 5.12 | RISK: app/modules/telephony/service.py lines 64 to 77 (_decoded_fields) return an empty dict when decryption fails (key not set, wrong key, bad data). Then service.py lines 187 to 190 in set_credentials start from that empty dict, merge only the new fields and encrypt again. Fields saved before are lost without an error. Test test_a_wrong_telephony_key_makes_saved_credentials_read_as_not_set covers the read side only. |
| 36 | 5.12 | RISK: GET credentials returns carrier secrets in plain text to the browser by design. Controls in code: Super Admin only, audited each time, no-store headers. No rate limit found in this module. |
| 37 | 5.14 | RISK: the list has no limit and no pagination (app/modules/phone_numbers/service.py lines 25 to 33). Size of the table is not known. |
| 38 | 5.15 | RISK: chat text and S3 file keys are stored as plain text in the database. app/modules/support/store.py line 13: "Comment text and file keys are plain text in the database today (as the admin app writes them). [TO CONFIRM] whether they get encrypted." docs/support-tickets-contract.md line 58 says the same ("Not done yet"). History: commit c8addf8 (2026-12-02) added encryption of chat and S3 keys with the PII master key, derived per tenant. Commit 7a0db49 (2026-12-03) moved tickets to the tenant app's admin tables and sa_support_tickets became the overlay. After that the chat text is read as written by the tenant app (app/modules/support/service.py lines 70 and 91). |
| 39 | 5.15 | RISK: app/core/crypto.py functions encrypt_for_tenant and decrypt_for_tenant (from about line 94) have no caller in app code. Only tests/test_support_tickets.py line 540 uses them. Their comment still says they are for support ticket chat and S3 file keys, and the comment in app/core/config.py lines 59 to 60 says PII_ENCRYPTION_MASTER_KEY locks support chat and file keys. The comments no longer match what the code does. |
| 40 | 5.15 | RISK: this module reads and writes tables the tenant app owns, with raw SQL and no model (models.py lines 14 to 16). A column or value change in the tenant app can break these routes without a migration error here. |
| 41 | 5.15 | RISK: remarks are plain text in sa_support_tickets.remarks (not encrypted). |
| 42 | 5.15 | RISK: the ticket list is cut at 1000 rows with no paging (app/modules/support/service.py line 20). |
| 43 | 5.16 | RISK: Phone Numbers link may not open. The sidebar links to /super-admin/phone-numbers (app/components/super-admin-sidebar.tsx line 57) and the router has the key phone-numbers (app/common/page-router.tsx line 38), but next.config.ts has no rewrite for it (the file has no match for "phone-numbers"). Every other sidebar entry has a rewrite. It was not run. |
| 44 | 5.16 | RISK: request() has no 401 handling (app/components/tenants/tenant-api.ts lines 56 to 76). Only the 30 second session check moves the user to login. |
| 45 | 5.16 | RISK: the route app/profile-photo/route.ts has no authentication check and writes one global file for all users. |
| 46 | 5.16 | RISK: route protection is client side only. No middleware or proxy file exists. The page content renders in the browser tree and is hidden by an attribute until the check passes (app/components/super-admin-layout.tsx line 69). |
| 47 | 5.16 | RISK: Profile security controls are not wired. Change Password sends nothing and the 2FA switch is local state (app/pages/profile.tsx lines 343, 776). The screen shows them as normal controls. |
| 48 | 5.16 | RISK: the default API address http://localhost:8008 is written in 4 files. A build made without NEXT_PUBLIC_API_URL points the browser at localhost. |
| 49 | 5.16 | RISK: test coverage is limited to rules and source text. Pages, login, the session gate and the photo route have no test (see Frontend tests). |
| 50 | 6.1 | RISK: env.py (backend/alembic/env.py:8-20) does not import the model modules for sa_tenant_agent_config, sa_tenant_concurrent_calls and sa_tenant_data_retention, so autogenerate may miss them [TO CONFIRM]. |
| 51 | 6.2 | RISK: duplicate revision ids h8c4e0f2d691 and i9d5f1a3e702 (files named with " copy"). Behaviour in Alembic is [TO CONFIRM]. Reason for the copies is [TO CONFIRM] (b3727de gives none). |
| 52 | 6.2 | RISK: ci-cd.yml:118 and test_llm_token_pool.py:445 name a head that is not the head. The test is deselected in CI (ci-cd.yml:126). |
| 53 | 6.3 | RISK: sa_access_items, sa_telephony_providers and phone_numbers have no GRANT line in docs/db-grants.sql. Whether the servers have them granted another way is [TO CONFIRM]. |
| 54 | 7.1 | RISK: three data changing routes (session delete, sign out others, profile edit) are outside the audit manifest. Files: backend/tests/test_audit_coverage.py:22-64; backend/app/modules/auth/router.py:111 and 120; backend/app/modules/profile/router.py:50. |
| 55 | 7.1 | RISK: head test names a head that is not the head (test_llm_token_pool.py:445). |
| 56 | 7.1 | RISK: the test chain does not run every migration, so a faulty tenant side or later migration would pass these tests. |

### 8.3 Items to confirm, by section

Count of [TO CONFIRM] marks in each section. Total 170. Each mark sits next to the statement the code does not prove.

| Section | Marks |
|---|---|
| 3.1 | 3 |
| 3.2 | 2 |
| 3.3 | 4 |
| 3.4 | 2 |
| 4.3 | 2 |
| 4.10 | 4 |
| 5.1 | 3 |
| 5.2 | 4 |
| 5.3 | 8 |
| 5.4 | 3 |
| 5.5 | 4 |
| 5.6 | 9 |
| 5.7 | 4 |
| 5.8 | 4 |
| 5.9 | 7 |
| 5.10 | 11 |
| 5.11 | 7 |
| 5.12 | 8 |
| 5.13 | 4 |
| 5.14 | 3 |
| 5.15 | 8 |
| 5.16 | 13 |
| 6.1 | 41 |
| 6.2 | 5 |
| 6.3 | 2 |
| 7.1 | 2 |
| 7.2 | 1 |
| 7.3 | 2 |

### 8.4 Not covered by this document

- The tenant application (the SaaS product) and its database tables other than the shared ones named in section 6.1.
- The state of any real database, server or deployment. No source in this repository records it.
- Results of any test run. None was run.
- Cost, price, margin and client data. None is held in this repository.


---

# Part 2. Branch dev-parna: what was done on this branch

## 2.1 Branch facts

Source: git only, read on 2026-12-18. The list is the commits that are on dev-parna and not on main (git log main..dev-parna).

| Item | Value |
|---|---|
| Base (merge-base of main and dev-parna) | 3fc40bb |
| Branch head when this section was written | ea2e77e |
| Commits not on main | 73 (57 normal commits and 16 merge commits) |
| First and last commit date | 2026-12-02 and 2026-12-17 |
| Change against main | 205 files changed, 18739 insertions(+), 1306 deletions(-) |
| New migration files against main | 38 (list in 2.4) |

Authors as recorded by git (the name on a commit is a setting on the computer that made it. It does not prove who wrote the work):

| Author name | Normal commits | Merge commits |
|---|---|---|
| AIINTIME | 34 | 4 |
| AIFORINTIME | 9 | 5 |
| Soudip | 11 | 2 |
| intime-subhadip | 3 | 5 |

Branches merged into dev-parna, as named in the merge commit messages: soudip, dev_sourin, dev, ishanu, main. Merge 6f4be98 has the subject Telephony Reords and joins 422cb8f and b0b1791.

## 2.2 Work log by theme

Each row is one commit. What it delivers is taken from the commit subject, its file list and its migrations. A commit appears in one theme only. Column Tests is the number of test files the commit touched, not a pass result. Nothing was run to write this section.

### Profile and sign-in sessions

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-02 | 5b6f50a | Soudip | Adds the sa_profile table (q9c4e6a8b732) and the profile module, records browser and IP on each sign-in (s3f9b5d7c041, auth/devices.py), adds the Profile page and the profile-photo route. Also adds 5 personal task files under outputs/ishanu_tasks_20261201 (removed later by 04207de). | 0 |
| 2026-12-03 | 8d8e6cc | Soudip | Fix for the profile photo upload on DEV (2 frontend files). | 0 |
| 2026-12-03 | 30267f2 | Soudip | Moves the profile photo route out of /api so the backend proxy does not catch it (3 frontend files). | 0 |
| 2026-12-07 | 07b6484 | AIINTIME | Profile page opens empty when no sa_profile row exists; the row is created on first save (3 backend, 4 frontend, 2 test files). | 2 |
| 2026-12-15 | a406554 | AIINTIME | Migrations for recycle bin settings (e2a7c4f9b315), contact delete history (f3c6b8a1d947) and phone number deleted_at (a8d2f6c4e193). Adds the Super Admin profile image frontend/public/sa-profile/profile.png. | 0 |

### Support tickets

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-02 | 958e04f | AIFORINTIME | Support tickets raised by tenant admins, stored in sa_support_tickets, attachments in S3. Migration s2e8b4d6f071. Touches 5 test files. | 5 |
| 2026-12-02 | c8addf8 | AIFORINTIME | Encrypts support ticket chat and S3 keys with the PII master key, derived per tenant. 8 backend files, 2 test files. Superseded later: the current code stores chat and keys as plain text (see 5.15 in Part 1). | 2 |
| 2026-12-03 | 7a0db49 | AIFORINTIME | Support tickets read the admin ticket tables; sa_support_tickets becomes the Super Admin overlay. Migrations t3a9c1e5b742 and u4b0d2f6c853. 11 backend files, 3 test files. | 3 |
| 2026-12-03 | 3c53f2c | AIFORINTIME | Support UI shows waiting-on-client, closed and urgent, and shows unknown ticket values as plain text (3 frontend files). | 0 |
| 2026-12-05 | 5bccc64 | Soudip | Adds a category to the support ticket (3 backend, 5 frontend files, 1 test file). | 1 |
| 2026-12-07 | 7b79dd1 | AIFORINTIME | Support: reads tenant status events in the ticket history (2 backend files, 1 test file). | 1 |
| 2026-12-09 | 08e0c76 | AIINTIME | Test fix: raise the ticket before the hand-made events in the tenant status history test. | 1 |
| 2026-12-10 | dd5a26b | AIFORINTIME | Changes in the support ticket folder structure (4 backend files, 1 test file). | 1 |
| 2026-12-10 | 94355f6 | AIFORINTIME | Support: drops the old attachment key shape and accepts only voiceai-ticket-attachments/<tenant_id>/images or files (3 backend files, 1 test file). | 1 |

### Agent Config (Studio Controls) and limits

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-03 | 4905443 | Soudip | Agent Config added to the Studio Controls page (14 frontend files, 2 backend files). | 0 |
| 2026-12-03 | f1429ac | Soudip | Agent Config linked to the backend: tenant_config module, migration t5b1d7f9a263, 6 test files touched. | 6 |
| 2026-12-03 | 5fd53a4 | AIFORINTIME | Migration t5b1d7f9a263 (tenant agent config) and the merge revision v6c2e8a0d374 that joins it with the support tickets head. | 0 |
| 2026-12-04 | a444283 | AIINTIME | Test fix: the agent config audit action is expected to be absent in the merge clash test (1 test file). | 1 |
| 2026-12-14 | ce54b0d | AIINTIME | Agent Config: versions per agent up to 100, defaults of 50 agents and 50 versions. Migrations f6a2c8d0b479 and g7b3d9e1c580 (6 backend files, 2 test files). | 2 |

### Enable Modules and Edit or View caps

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-05 | 94a6336 | AIINTIME | Edit or View caps per tenant for modules, sub-pages, agent tabs and actions (18 backend, 5 frontend, 8 test files). The same commit adds migrations 8121b65dfe16 (tenant_ai_defaults) and w7d3f9b1c485 (call_usage tables), which its subject does not mention, and x8e4a0c2d596_sa_tenant_access_caps, deleted by e031c71. | 8 |
| 2026-12-05 | e031c71 | AIINTIME | Real ids and foreign keys for Agent Studio caps, collapsible sub-page rows. Migrations y9f5b1d3e607 and z0a6c2e4f718. Deletes the first caps migration file x8e4a0c2d596_sa_tenant_access_caps.py. | 3 |
| 2026-12-05 | 9f131be | AIINTIME | Drops the unused tenant_ai_defaults table (migration x8e4a0c2d596f). | 0 |
| 2026-12-09 | 825d907 | AIINTIME | Modules page: unique keys in the confirm list, a tab shows under its sub-page (1 frontend file). | 0 |
| 2026-12-10 | 24beed4 | Soudip | Enable Modules screen fully redesigned (7 frontend files). | 0 |
| 2026-12-11 | 077a007 | AIINTIME | Tests for modules levels point at the redesigned cards (1 frontend test file). | 1 |

### Tenants: Firebase password sync and data retention

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-10 | 92e8489 | AIINTIME | A tenant admin password reset is mirrored to Firebase when the account is linked (7 backend files, 1 test file). | 1 |
| 2026-12-15 | 9669a66 | AIINTIME | Data retention days per tenant with a slider in the Tenant profile panel. Migrations h8c4e0f2d691 (calls.recording_storage) and i9d5f1a3e702 (sa_tenant_data_retention). 15 backend, 4 frontend, 6 test files. | 6 |
| 2026-12-16 | 0b77575 | AIINTIME | Data retention allows 1 day as the lowest value, slider has seven stops. Migration j0e6a2b4c813 (5 backend, 2 frontend, 3 test files). | 3 |

### Telephony carriers, Tenant Telephony and phone numbers

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-17 | bbe6904 | intime-subhadip | Dynamic carrier credentials for Twilio, Vobiz, AVOXI and Telnyx. Migration n2b6d4f8a913 (sa_telephony_providers). 10 backend, 4 frontend, 2 test files. | 2 |
| 2026-12-17 | ea1b4d4 | intime-subhadip | Subject is Fixed bugs. The change adds seven telephony audit actions (telephony_provider_created, updated, enabled, disabled, deleted, telephony_cred_set, telephony_cred_removed) to the allowed list and the audit labels, and updates 3 test files. | 3 |
| 2026-12-17 | 9910955 | AIINTIME | Concurrent Calls per carrier, show or hide eye on secret fields, own TELEPHONY_ENCRYPTION_KEY. Migration l2c8e4a0f957 (9 backend, 3 frontend, 3 test files). | 3 |
| 2026-12-17 | cec5dfb | AIINTIME | Telephony gets its own page under Platform Settings and leaves the AI Service Console tabs (7 frontend files, 1 test file). | 1 |
| 2026-12-17 | 3ae15ec | AIINTIME | Edit credentials shows the saved values and is audited (action telephony_cred_viewed, migration m3d9f5b1c068); browser autofill stopped (8 backend, 3 frontend, 3 test files). | 3 |
| 2026-12-17 | 422cb8f | intime-subhadip | Phone Numbers: cross-tenant read-only view and carrier purchase details. Migration o3c7e5a9f024 (8 backend, 5 frontend, 2 test files). | 2 |
| 2026-12-17 | b0b1791 | AIINTIME | Design of the Tenant Telephony page with sample data (8 frontend files, 1 test file). | 1 |
| 2026-12-17 | 387b079 | AIINTIME | Adds migration p4d8f6b2a135 (phone_numbers.provider_id). | 0 |
| 2026-12-17 | ea2e77e | AIINTIME | Tenant Telephony page made live with a per-tenant concurrent calls pool. Migration q5e9a7c3b246 (sa_tenant_concurrent_calls). 14 backend, 6 frontend, 4 test files. | 4 |

### Dashboard and founder pages

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-03 | 1c0e66c | AIINTIME | Resets ishanu to dev-parna and keeps the founder-revenue (Revenue and Usage) page (1 frontend file). | 0 |
| 2026-12-03 | 7c7e90e | AIINTIME | Restores the revenue-usage-charts component and extended mock data for the founder-revenue page (2 frontend files). | 0 |
| 2026-12-03 | 6932553 | Soudip | Client portfolio page edited (2 frontend files). | 0 |
| 2026-12-07 | 4a61868 | Soudip | Dashboard KPIs added (16 frontend files). | 0 |
| 2026-12-07 | 473d56a | Soudip | Revenue and Usage page: KPI layout only; the commit says the KPIs are not fixed (14 frontend files). | 0 |

### Migration chain shared with the SaaS repo

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-02 | 72b88cb | AIINTIME | Removes the merge revision t4a0c6e8d152, because dev_sourin already linked the heads. | 0 |
| 2026-12-08 | 3c49015 | AIFORINTIME | DeepSeek logo and provider icon (frontend). Also adds migrations a1b7d3f9c024 (tools soft delete), k3f8a2c9d716 (knowledge_bases recycle bin) and y9f5b1d3e847 (CHECK values on support tickets), and deletes frontend/public/sa-profile/profile.png. The subject mentions only DeepSeek. | 0 |
| 2026-12-09 | e427a6d | AIINTIME | Aligns the migration chain with the SaaS repo so there is one head (touches a1b7d3f9c024 and e4c9a7b1d205). | 0 |
| 2026-12-09 | bedfbd5 | AIINTIME | Adds migration b2c8e4a1d935 (consents retention), copied from the SaaS repo. | 0 |
| 2026-12-09 | 1d3a00e | AIINTIME | Adds migration c3d9f5b2e146 (consents retention proof), copied from the SaaS repo. | 0 |
| 2026-12-10 | b9bd795 | AIINTIME | Adds migration d4e0a6c3f257 (app_audit_log), copied from the SaaS repo. | 0 |
| 2026-12-10 | f424238 | AIINTIME | Adds migration e5f1b7d4a368 (consents storage choice), copied from the SaaS repo. | 0 |
| 2026-12-16 | b3727de | AIINTIME | Adds the two files h8c4e0f2d691_calls_recording_storage copy.py and i9d5f1a3e702_sa_tenant_data_retention copy.py. They reuse the revision ids of the originals (see Part 1, section 8). | 0 |
| 2026-12-16 | 4421fa9 | AIINTIME | Adds migrations k1f7b3c5d924 (users: test_admin role) and k5a9c1e3b748 (calls: partial index for the data retention job). | 0 |

### CI/CD and repository hygiene

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-02 | c8aa36b | AIINTIME | CI/CD pipeline for the main and dev VPS with Docker (docker-compose.yml and workflow files). | 0 |
| 2026-12-02 | 21c6106 | AIINTIME | Adds a gitignore rule for the personal task files in outputs/ishanu_tasks_20261201. | 0 |
| 2026-12-02 | c810ec1 | AIINTIME | CI deselects the backend tests that already fail on dev_sourin (1 workflow file). | 0 |
| 2026-12-02 | 966ec40 | AIINTIME | Test database URL built with make_url so tests run on Linux (tests/conftest.py). | 1 |
| 2026-12-03 | 1280751 | AIINTIME | CI deploys dev from the dev branch instead of dev-parna (1 workflow file). | 0 |
| 2026-12-03 | 04207de | Soudip | Removes the outputs folder (5 files). | 0 |

### Merge commits (16)

| Date | Commit | Author | What it delivers | Tests |
|---|---|---|---|---|
| 2026-12-02 | 156b9f5 | AIFORINTIME | Merge of branch soudip into dev_sourin (parents 958e04f, 5b6f50a). | 0 |
| 2026-12-02 | 46a9ad4 | AIINTIME | Merge of origin/dev_sourin (support tickets) into dev-parna. | 0 |
| 2026-12-02 | 48944f2 | AIINTIME | Merge of origin/soudip (profile page) into dev-parna. | 0 |
| 2026-12-02 | 2285e85 | AIINTIME | Merge of origin/dev_sourin (encrypted support ticket chat) into dev-parna. | 0 |
| 2026-12-03 | 598f840 | Soudip | Merge of the soudip branch (parents 1280751, 6932553). | 0 |
| 2026-12-04 | 88fa93a | AIINTIME | Merge of origin/dev_sourin into dev-parna, on top of origin/dev. | 0 |
| 2026-12-04 | f6eaf4c | AIFORINTIME | Merge of soudip into dev_sourin. | 0 |
| 2026-12-05 | c91b6d5 | AIFORINTIME | Merge of branch soudip into dev_sourin. | 0 |
| 2026-12-07 | ce67bb1 | intime-subhadip | Merge of origin/soudip into dev (author intime-subhadip). | 0 |
| 2026-12-07 | 1f4da42 | intime-subhadip | Merge of origin/dev_sourin into dev (author intime-subhadip). | 0 |
| 2026-12-07 | b720b07 | intime-subhadip | Merge of origin/ishanu into dev (author intime-subhadip). | 0 |
| 2026-12-07 | 54d27c5 | Soudip | Merge with the soudip branch (author Soudip). | 0 |
| 2026-12-07 | 08b2573 | intime-subhadip | Merge of origin/dev into dev (author intime-subhadip). | 0 |
| 2026-12-07 | 2d22096 | AIFORINTIME | Merge of branch dev into dev_sourin. | 0 |
| 2026-12-08 | 8dfe38e | AIFORINTIME | Merge of branch main into dev_sourin. | 0 |
| 2026-12-17 | 6f4be98 | intime-subhadip | Merge of 422cb8f and b0b1791 (subject: Telephony Reords). | 0 |

## 2.3 Complete commit table (oldest first)

| No | Date | Commit | Author | Type | Subject (verbatim) | Migrations in the commit |
|---|---|---|---|---|---|---|
| 1 | 2026-12-02 | 5b6f50a | Soudip | commit | profile page 90% done | q9c4e6a8b732_sa_profile.py; s3f9b5d7c041_sa_auth_sessions_device.py |
| 2 | 2026-12-02 | 958e04f | AIFORINTIME | commit | feat: support tickets from tenant admins, stored in sa_support_tickets, attachments in S3 | s2e8b4d6f071_sa_support_tickets_rebuild.py |
| 3 | 2026-12-02 | 156b9f5 | AIFORINTIME | MERGE | Merge branch 'soudip' of https://github.com/AIINTIME/Voice-AI-Super-Admin into dev_sourin | - |
| 4 | 2026-12-02 | c8aa36b | AIINTIME | commit | feat: CI/CD pipeline for main and dev VPS with Docker | - |
| 5 | 2026-12-02 | 46a9ad4 | AIINTIME | MERGE | Merge origin/dev_sourin into dev-parna: support tickets from tenant admins | - |
| 6 | 2026-12-02 | 48944f2 | AIINTIME | MERGE | Merge origin/soudip into dev-parna: profile page | - |
| 7 | 2026-12-02 | c8addf8 | AIFORINTIME | commit | feat: encrypt support ticket chat and S3 keys with the PII master key, derived per tenant | - |
| 8 | 2026-12-02 | 2285e85 | AIINTIME | MERGE | Merge origin/dev_sourin into dev-parna: encrypted support ticket chat | - |
| 9 | 2026-12-02 | 72b88cb | AIINTIME | commit | chore: drop merge revision t4a0c6e8d152, dev_sourin already linked the heads | - |
| 10 | 2026-12-02 | 21c6106 | AIINTIME | commit | chore: ignore the personal task files in outputs/ishanu_tasks_20261201 | - |
| 11 | 2026-12-02 | c810ec1 | AIINTIME | commit | ci: deselect the backend tests that already fail on dev_sourin | - |
| 12 | 2026-12-02 | 966ec40 | AIINTIME | commit | fix(tests): build the test database URL with make_url so tests run on Linux | - |
| 13 | 2026-12-03 | 1280751 | AIINTIME | commit | ci: deploy dev from the dev branch instead of dev-parna | - |
| 14 | 2026-12-03 | 04207de | Soudip | commit | chore: remove the outputs folder | - |
| 15 | 2026-12-03 | 1c0e66c | AIINTIME | commit | Reset ishanu to dev-parna, preserve founder-revenue (Revenue and Usage) page | - |
| 16 | 2026-12-03 | 7c7e90e | AIINTIME | commit | Restore revenue-usage-charts component and extended mockup data for founder-revenue page | - |
| 17 | 2026-12-03 | 4905443 | Soudip | commit | agent config added in Studio Control Page | - |
| 18 | 2026-12-03 | f1429ac | Soudip | commit | feat: new agent config linked with backend | t5b1d7f9a263_sa_tenant_agent_config.py |
| 19 | 2026-12-03 | 7a0db49 | AIFORINTIME | commit | feat: support tickets read the admin ticket tables, sa_support_tickets becomes the Super Admin overlay | t3a9c1e5b742_support_on_admin_tables.py; u4b0d2f6c853_sa_support_tickets_overlay.py |
| 20 | 2026-12-03 | 6932553 | Soudip | commit | feat: client portfolio edited | - |
| 21 | 2026-12-03 | 598f840 | Soudip | MERGE | merged with soudip branch | - |
| 22 | 2026-12-03 | 8d8e6cc | Soudip | commit | fix: profile photo upload on DEV | - |
| 23 | 2026-12-03 | 30267f2 | Soudip | commit | fix: move the profile photo route out of /api so the backend proxy does not catch it | - |
| 24 | 2026-12-03 | 3c53f2c | AIFORINTIME | commit | feat(support-ui): show waiting-on-client, closed and urgent, and unknown ticket values as plain text | - |
| 25 | 2026-12-03 | 5fd53a4 | AIFORINTIME | commit | feat(db): add tenant agent config migration and merge it with the support tickets head | t5b1d7f9a263_sa_tenant_agent_config.py; v6c2e8a0d374_merge_agent_config_and_support_tickets.py |
| 26 | 2026-12-04 | 88fa93a | AIINTIME | MERGE | Merge origin/dev_sourin into dev-parna (on top of origin/dev) | - |
| 27 | 2026-12-04 | a444283 | AIINTIME | commit | fix(tests): expect the agent config audit action to be absent in the merge clash test | - |
| 28 | 2026-12-04 | f6eaf4c | AIFORINTIME | MERGE | merge: bring soudip into dev_sourin | - |
| 29 | 2026-12-05 | 5bccc64 | Soudip | commit | feat: added catgory to support ticket | - |
| 30 | 2026-12-05 | c91b6d5 | AIFORINTIME | MERGE | Merge branch 'soudip' of https://github.com/AIINTIME/Voice-AI-Super-Admin into dev_sourin | - |
| 31 | 2026-12-05 | 94a6336 | AIINTIME | commit | feat(modules): Edit or View caps per tenant for modules, sub-pages, agent tabs and actions | 8121b65dfe16_tenant_ai_defaults.py; w7d3f9b1c485_call_usage_tables.py; x8e4a0c2d596_sa_tenant_access_caps.py |
| 32 | 2026-12-05 | e031c71 | AIINTIME | commit | feat(modules): real ids and foreign keys for Agent Studio caps, collapsible sub-page rows | y9f5b1d3e607_sa_access_items_and_caps.py; z0a6c2e4f718_sa_access_items_agent_studio.py |
| 33 | 2026-12-05 | 9f131be | AIINTIME | commit | feat(db): drop the unused tenant_ai_defaults table (x8e4a0c2d596f) | x8e4a0c2d596f_drop_tenant_ai_defaults.py |
| 34 | 2026-12-07 | ce67bb1 | intime-subhadip | MERGE | Merge remote-tracking branch 'origin/soudip' into dev | - |
| 35 | 2026-12-07 | 1f4da42 | intime-subhadip | MERGE | Merge remote-tracking branch 'origin/dev_sourin' into dev | - |
| 36 | 2026-12-07 | b720b07 | intime-subhadip | MERGE | Merge remote-tracking branch 'origin/ishanu' into dev | - |
| 37 | 2026-12-07 | 54d27c5 | Soudip | MERGE | merge with soudip branch | - |
| 38 | 2026-12-07 | 08b2573 | intime-subhadip | MERGE | Merge remote-tracking branch 'origin/dev' into dev | - |
| 39 | 2026-12-07 | 7b79dd1 | AIFORINTIME | commit | fix(support): read tenant status events in the ticket history | - |
| 40 | 2026-12-07 | 2d22096 | AIFORINTIME | MERGE | Merge branch 'dev' of https://github.com/AIINTIME/Voice-AI-Super-Admin into dev_sourin | - |
| 41 | 2026-12-07 | 07b6484 | AIINTIME | commit | fix(profile): open the Profile page empty when no sa_profile row exists, create the row on first save | - |
| 42 | 2026-12-07 | 4a61868 | Soudip | commit | feat: dashboard kpi added | - |
| 43 | 2026-12-07 | 473d56a | Soudip | commit | feat: revenue and usage page only kpi layout is done and KPIs are not fixed till now | - |
| 44 | 2026-12-08 | 8dfe38e | AIFORINTIME | MERGE | Merge branch 'main' of https://github.com/AIINTIME/Voice-AI-Super-Admin into dev_sourin | - |
| 45 | 2026-12-08 | 3c49015 | AIFORINTIME | commit | added the deepseek | a1b7d3f9c024_tools_soft_delete.py; k3f8a2c9d716_knowledge_bases_recycle_bin.py; y9f5b1d3e847_support_tickets_check_values.py |
| 46 | 2026-12-09 | e427a6d | AIINTIME | commit | fix(alembic): align the migration chain with the SaaS repo, one head | a1b7d3f9c024_tools_soft_delete.py; e4c9a7b1d205_leads_and_follow_up.py |
| 47 | 2026-12-09 | bedfbd5 | AIINTIME | commit | chore(alembic): add b2c8e4a1d935 (consents retention) from the SaaS repo | b2c8e4a1d935_consents_retention.py |
| 48 | 2026-12-09 | 1d3a00e | AIINTIME | commit | chore(alembic): add c3d9f5b2e146 (consents retention proof) from the SaaS repo | c3d9f5b2e146_consents_retention_proof.py |
| 49 | 2026-12-09 | 08e0c76 | AIINTIME | commit | fix(tests): raise the ticket before the hand-made events in the tenant status history test | - |
| 50 | 2026-12-09 | 825d907 | AIINTIME | commit | fix(modules): unique keys in the confirm list, show a tab under its sub-page | - |
| 51 | 2026-12-10 | b9bd795 | AIINTIME | commit | chore(alembic): add d4e0a6c3f257 (app_audit_log) from the SaaS repo | d4e0a6c3f257_app_audit_log.py |
| 52 | 2026-12-10 | f424238 | AIINTIME | commit | chore(alembic): add e5f1b7d4a368 (consents storage choice) from the SaaS repo | e5f1b7d4a368_consents_storage_choice.py |
| 53 | 2026-12-10 | 92e8489 | AIINTIME | commit | feat(tenants): mirror a tenant admin password reset to Firebase when the account is linked | - |
| 54 | 2026-12-10 | 24beed4 | Soudip | commit | feat: Enable module fully re designed | - |
| 55 | 2026-12-10 | dd5a26b | AIFORINTIME | commit | added changes in the support ticket folder structure | - |
| 56 | 2026-12-10 | 94355f6 | AIFORINTIME | commit | fix(support): drop the old attachment key shape, accept only voiceai-ticket-attachments/<tenant_id>/images | - |
| 57 | 2026-12-11 | 077a007 | AIINTIME | commit | fix(tests): point the modules level tests at the redesigned cards | - |
| 58 | 2026-12-14 | ce54b0d | AIINTIME | commit | feat(agent-config): versions per agent up to 100, defaults of 50 agents and 50 versions | f6a2c8d0b479_agent_delete_keeps_history.py; g7b3d9e1c580_sa_tenant_agent_config_limits_100.py |
| 59 | 2026-12-15 | a406554 | AIINTIME | commit | feat(recycle-bin): migrations for recycle bin settings, contact delete history, phone number deleted_at; add SA profile image | a8d2f6c4e193_phone_numbers_deleted_at.py; e2a7c4f9b315_recycle_bin_settings.py; f3c6b8a1d947_contact_delete_keeps_history.py |
| 60 | 2026-12-15 | 9669a66 | AIINTIME | commit | feat(tenants): data retention days per tenant, slider in the Tenant profile panel | h8c4e0f2d691_calls_recording_storage.py; i9d5f1a3e702_sa_tenant_data_retention.py |
| 61 | 2026-12-16 | 0b77575 | AIINTIME | commit | feat(tenants): data retention allows 1 day as the lowest value, slider has seven stops | j0e6a2b4c813_sa_tenant_data_retention_one_day.py |
| 62 | 2026-12-16 | b3727de | AIINTIME | commit | chore(alembic): add the two copy migration files h8c4e0f2d691 and i9d5f1a3e702 | h8c4e0f2d691_calls_recording_storage copy.py; i9d5f1a3e702_sa_tenant_data_retention copy.py |
| 63 | 2026-12-16 | 4421fa9 | AIINTIME | commit | chore(alembic): add k1f7b3c5d924 test admin role and k5a9c1e3b748 calls retention index | k1f7b3c5d924_add_test_admin_role.py; k5a9c1e3b748_calls_retention_pending_index.py |
| 64 | 2026-12-17 | bbe6904 | intime-subhadip | commit | feat(telephony): dynamic carrier credentials for Twilio, Vobiz, AVOXI, Telnyx | n2b6d4f8a913_sa_telephony_providers.py |
| 65 | 2026-12-17 | ea1b4d4 | intime-subhadip | commit | Fixed bugs | - |
| 66 | 2026-12-17 | 9910955 | AIINTIME | commit | feat(telephony): Concurrent Calls per carrier, show/hide eye on secret fields, own TELEPHONY_ENCRYPTION_KEY | l2c8e4a0f957_sa_telephony_concurrent_calls.py |
| 67 | 2026-12-17 | cec5dfb | AIINTIME | commit | feat(telephony): own page under Platform Settings, removed from the AI Service Console tabs | - |
| 68 | 2026-12-17 | 3ae15ec | AIINTIME | commit | feat(telephony): Edit credentials shows the saved values, audited; stop browser autofill | m3d9f5b1c068_sa_telephony_cred_viewed_audit.py |
| 69 | 2026-12-17 | 422cb8f | intime-subhadip | commit | feat(phone-numbers): cross-tenant read-only view, and record carrier purchase details | o3c7e5a9f024_phone_number_purchase_details.py |
| 70 | 2026-12-17 | b0b1791 | AIINTIME | commit | feat(tenant-telephony): design of the Tenant Telephony page with sample data | - |
| 71 | 2026-12-17 | 6f4be98 | intime-subhadip | MERGE | Telephony Reords | - |
| 72 | 2026-12-17 | 387b079 | AIINTIME | commit | chore(alembic): add p4d8f6b2a135 phone_numbers.provider_id | p4d8f6b2a135_phone_numbers_provider_id.py |
| 73 | 2026-12-17 | ea2e77e | AIINTIME | commit | feat(tenant-telephony): make the page live with a per-tenant concurrent calls pool | q5e9a7c3b246_sa_tenant_concurrent_calls.py |

## 2.4 New migrations on this branch (38 files)

Read from the files in git (git diff main dev-parna). Revision and parent are as written in each file. Purpose is the first line of the file docstring. Column Added in is the commit that added the file. The tables created here by SaaS-owned names (for example consents, leads, app_audit_log) are copies of migrations from the SaaS repo where the commit message or docstring says so, and are marked [TO CONFIRM] otherwise.

| File | Revision | Parent | Purpose (docstring) | Added in |
|---|---|---|---|---|
| 8121b65dfe16_tenant_ai_defaults.py | 8121b65dfe16 | w7d3f9b1c485 | tenant_ai_defaults: the LLM, STT and TTS default an Admin chose (Settings > Model & AI Preferences) | 94a6336 |
| a1b7d3f9c024_tools_soft_delete.py | a1b7d3f9c024 | e4c9a7b1d205 | tools: soft delete (deleted_at, removed_at). A tool is never deleted from the database. | 3c49015 |
| a8d2f6c4e193_phone_numbers_deleted_at.py | a8d2f6c4e193 | f3c6b8a1d947 | phone_numbers: adds a Telephony recycle bin (deleted_at), where deleting a number today is instant and irrever | a406554 |
| b2c8e4a1d935_consents_retention.py | b2c8e4a1d935 | a1b7d3f9c024 | consents: rename user_consents to consents, add tenant_id and the company's retention choice. | bedfbd5 |
| c3d9f5b2e146_consents_retention_proof.py | c3d9f5b2e146 | b2c8e4a1d935 | consents: the proof of who gave or withdrew the Retention consent, one column per box. | 1d3a00e |
| d4e0a6c3f257_app_audit_log.py | d4e0a6c3f257 | c3d9f5b2e146 | app_audit_log: the application audit record, append-only and tamper-evident, one chain per company | b9bd795 |
| e2a7c4f9b315_recycle_bin_settings.py | e2a7c4f9b315 | g7b3d9e1c580 | recycle bin settings: per-tenant on/off switch for whether deleting an agent, a telephony number, a tool, a | a406554 |
| e4c9a7b1d205_leads_and_follow_up.py | e4c9a7b1d205 | k3f8a2c9d716 | leads (CRM cards), lead activities, and automatic follow-up settings on campaigns | e427a6d |
| e5f1b7d4a368_consents_storage_choice.py | e5f1b7d4a368 | d4e0a6c3f257 | consents: the company's storage choice (Settings > Database Setup), NULL until an Admin chooses | f424238 |
| f3c6b8a1d947_contact_delete_keeps_history.py | f3c6b8a1d947 | e2a7c4f9b315 | contacts: deleting a contact for good (the Contacts recycle bin's "Delete permanently") keeps its calls and | a406554 |
| f6a2c8d0b479_agent_delete_keeps_history.py | f6a2c8d0b479 | e5f1b7d4a368 | agents: deleting an agent for good keeps its calls, campaigns and test chats (the agent link becomes empty) | ce54b0d |
| g7b3d9e1c580_sa_tenant_agent_config_limits_100.py | g7b3d9e1c580 | f6a2c8d0b479 | sa_tenant_agent_config: versions per agent up to 100, new defaults of 50 agents and 50 versions | ce54b0d |
| h8c4e0f2d691_calls_recording_storage copy.py | h8c4e0f2d691 | a8d2f6c4e193 | calls.recording_storage: which bucket holds a call's recording file | b3727de |
| h8c4e0f2d691_calls_recording_storage.py | h8c4e0f2d691 | a8d2f6c4e193 | calls.recording_storage: which bucket holds a call's recording file | 9669a66 |
| i9d5f1a3e702_sa_tenant_data_retention copy.py | i9d5f1a3e702 | h8c4e0f2d691 | sa_tenant_data_retention: how many days each tenant's data is kept | b3727de |
| i9d5f1a3e702_sa_tenant_data_retention.py | i9d5f1a3e702 | h8c4e0f2d691 | sa_tenant_data_retention: how many days each tenant's data is kept | 9669a66 |
| j0e6a2b4c813_sa_tenant_data_retention_one_day.py | j0e6a2b4c813 | i9d5f1a3e702 | sa_tenant_data_retention: allow 1 day as the lowest value | 0b77575 |
| k1f7b3c5d924_add_test_admin_role.py | k1f7b3c5d924 | j0e6a2b4c813 | users: add the test_admin role alongside admin and user | 4421fa9 |
| k3f8a2c9d716_knowledge_bases_recycle_bin.py | k3f8a2c9d716 | y9f5b1d3e847 | knowledge_bases: recycle bin (two-layer soft delete) | 3c49015 |
| k5a9c1e3b748_calls_retention_pending_index.py | k5a9c1e3b748 | k1f7b3c5d924 | calls: partial index for the data retention job | 4421fa9 |
| l2c8e4a0f957_sa_telephony_concurrent_calls.py | l2c8e4a0f957 | n2b6d4f8a913 | sa_telephony_providers: concurrent_calls, how many calls a carrier may run at once | 9910955 |
| m3d9f5b1c068_sa_telephony_cred_viewed_audit.py | m3d9f5b1c068 | l2c8e4a0f957 | sa_audit_log: allow the action telephony_cred_viewed | 3ae15ec |
| n2b6d4f8a913_sa_telephony_providers.py | n2b6d4f8a913 | k5a9c1e3b748 | sa_telephony_providers: carrier credentials for Buy Phone Numbers, managed by the Super Admin | bbe6904 |
| o3c7e5a9f024_phone_number_purchase_details.py | o3c7e5a9f024 | m3d9f5b1c068 | phone_numbers: carrier reference, purchase price and purchase timestamp | 422cb8f |
| p4d8f6b2a135_phone_numbers_provider_id.py | p4d8f6b2a135 | o3c7e5a9f024 | phone_numbers.provider_id: the Super Admin's carrier row a number belongs to | 387b079 |
| q5e9a7c3b246_sa_tenant_concurrent_calls.py | q5e9a7c3b246 | p4d8f6b2a135 | sa_tenant_concurrent_calls: how many concurrent calls each tenant may run on each telephony carrier | ea2e77e |
| q9c4e6a8b732_sa_profile.py | q9c4e6a8b732 | r1d7f3a9c850 | sa_profile: the Super Admin's own profile details | 5b6f50a |
| s2e8b4d6f071_sa_support_tickets_rebuild.py | s2e8b4d6f071 | s3f9b5d7c041 | sa_support_tickets rebuilt for tickets raised by tenant admins | 958e04f |
| s3f9b5d7c041_sa_auth_sessions_device.py | s3f9b5d7c041 | q9c4e6a8b732 | sa_auth_sessions: remember the browser and IP address of each sign-in | 5b6f50a |
| t3a9c1e5b742_support_on_admin_tables.py | t3a9c1e5b742 | s2e8b4d6f071 | Support tickets: the Super Admin works on the admin ticket tables (additive changes only) | 7a0db49 |
| t5b1d7f9a263_sa_tenant_agent_config.py | t5b1d7f9a263 | s2e8b4d6f071 | sa_tenant_agent_config: the Agent Config limits of each tenant | 5fd53a4 |
| u4b0d2f6c853_sa_support_tickets_overlay.py | u4b0d2f6c853 | t3a9c1e5b742 | sa_support_tickets becomes the Super Admin overlay on an admin ticket | 7a0db49 |
| v6c2e8a0d374_merge_agent_config_and_support_tickets.py | v6c2e8a0d374 | (t5b1d7f9a263, u4b0d2f6c853) | merge: the tenant agent config revision (t5b1d7f9a263) and the support tickets overlay revision (u4b0d2f6c853) | 5fd53a4 |
| w7d3f9b1c485_call_usage_tables.py | w7d3f9b1c485 | v6c2e8a0d374 | call_usage and call_usage_items: stored per-call LLM, STT and TTS consumption, plus who placed a call | 94a6336 |
| x8e4a0c2d596f_drop_tenant_ai_defaults.py | x8e4a0c2d596f | z0a6c2e4f718 | drop tenant_ai_defaults: Settings > Model & AI Preferences is read only, so nothing saves a default any more | 9f131be |
| y9f5b1d3e607_sa_access_items_and_caps.py | y9f5b1d3e607 | 8121b65dfe16 | sa_access_items and sa_tenant_access_caps: the tabs and buttons of a sub-page, and the View caps the Super Adm | e031c71 |
| y9f5b1d3e847_support_tickets_check_values.py | y9f5b1d3e847 | x8e4a0c2d596f | support_tickets: CHECK constraints on category, priority and status | 3c49015 |
| z0a6c2e4f718_sa_access_items_agent_studio.py | z0a6c2e4f718 | y9f5b1d3e607 | sa_access_items: the buttons of the Tools, Knowledge Base and Regression Tests sub-pages, and three more under | e031c71 |

Notes on the list:

- Two files carry the word copy in the name and reuse the revision id of the original: h8c4e0f2d691 and i9d5f1a3e702. Added by b3727de. See Part 1, section 8.
- x8e4a0c2d596_sa_tenant_access_caps.py was added by 94a6336 and deleted by e031c71. It is not on the branch now.
- v6c2e8a0d374 is a merge revision with two parents (t5b1d7f9a263 and u4b0d2f6c853).
- Commits bedfbd5, 1d3a00e, b9bd795 and f424238 say the migration is from the SaaS repo. Whether the others in the list that touch SaaS-owned tables are also copies is [TO CONFIRM].


---

# Part 3. Update rule and change log

## 3.1 Update rule

This document is kept current by the following rule. It applies to every task done on this repository from now on.

- When a task is finished, update Part 1 for the feature that changed: routes, data, rules, audit actions, tests and open items.
- In the same step, add the work to Part 2 under the branch it was done on: date, commit id once it exists, author as recorded by git, files or migrations, tests touched, status.
- Add one row to the change log below.
- Write only what the code proves. Mark the rest [TO CONFIRM]. Do not state that a migration is applied unless a source says so.
- Style: short sentences, no em dashes, no asterisks, no emojis.
- When a new branch carries work, add a Part 2 for that branch. The name of the branch is in the Part 2 title.

## 3.2 Change log

| Version | Date | Change | By |
|---|---|---|---|
| 1.0 | 2026-12-18 | First issue. Part 1 written from the code at head ea2e77e of dev-parna. Part 2 written from git (73 commits not on main). No tests were run. | Claude Code |
