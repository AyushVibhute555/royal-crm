# M9 Evidence Report

Recorded: 2026-12-18 (Updated after M9c Verification & Stabilisation)

Evidence standard:
- A passing named test file and test name proves runtime behavior.
- Every gate below reflects actual command executions on `royalcrm_test` (ports `4100` / `3100`) with zero edits to demo database `royalcrm`.

---

## M9a Evidence

| Item | Status | Proof (Test File + Test Name) |
|---|---|---|
| Consent PATCH can only move to `revoked` & blocks marketing send/automation | **PASS** | `backend/tests/m9c-security.test.ts` → `revokes consent and blocks the next marketing send and automation` |
| Revoked session returns `401` on next call | **PASS** | `backend/tests/m9c-security.test.ts` → `revoked session returns 401 on next call` *(fixed real `sessions.orgId` vs `users.orgId` bug in `security/service.ts`)* |
| Deactivated user with valid cookie returns `401` | **PASS** | `backend/tests/m9c-security.test.ts` → `deactivated user with a valid cookie returns 401` |
| Offboarding forced failure midway rolls back atomically | **PASS** | `backend/tests/m9c-security.test.ts` → `offboarding forced failure midway leaves all state unchanged` |
| Agent Resigns E2E (offboard revokes agent session + Security/Settings UI) | **PASS** | `e2e/tests/m9c-settings-security.spec.ts` → `M9c Agent Resigns: offboard revokes agent session and reassignment audit is visible` |
| Last-Owner & self-lockout + parallel two-Owner demotion race | **PASS** | `backend/tests/m9c-security.test.ts` → `parallel Owner demotions leave at least one active Owner` |
| Refuse deactivation/demotion of Agent with open leads/tasks/conversations/holds/visits | **PASS** | `backend/tests/m9c-security.test.ts` → `refuses deactivating an Agent with open resources` |
| Promotion to Owner requires reason + `PROMOTE OWNER` + revokes sessions | **PASS** | `backend/tests/m9c-security.test.ts` → `promotion to Owner requires reason and typed confirmation and revokes existing sessions` *(fixed real `patchTeamRole` `sessions.orgId` filter bug)* |
| Deletion/access DSR create, approve, execute, export lifecycle | **PASS** | `backend/tests/m9c-workflows.test.ts` → `creates, approves, executes and exports a data-subject request` & `executes an approved deletion request` |
| Full-schema PII classification & universal planted-canary anonymisation scan | **PASS** | `backend/tests/m9c-pii.test.ts` → `classifies every single text/JSON/array column in information_schema and leaves zero unclassified columns` & `plants canary across buyer & workflow tables, anonymises lead, and scans EVERY text/JSON column across EVERY table` |
| Free-text financial & workflow PII rejection (`referenceNo`, `reason`, `lostNote`) | **PASS** | `backend/tests/m9c-pii.test.ts` → `rejects phone numbers, emails, and unsafe characters in financial & workflow free-text reason/reference fields` |
| Owner-only audit export with reason, 5,000 cap, formula escaping & audit entry | **PASS** | `backend/tests/m9c-workflows.test.ts` → `exports audit logs only for Owner with required reason, 5000 cap, formula escaping, and audit logging` |
| Failed-login audit logging & security alerts | **PASS** | `backend/tests/m9c-workflows.test.ts` → `records failed login in audit_logs and exposes security alerts endpoint cleanly` |
| Mutating tests use `DATABASE_URL_TEST` (`_test` suffix) without falling back to `DATABASE_URL` | **PASS** | `backend/tests/m9c-security.test.ts` → `enforces test database isolation without falling back to DATABASE_URL or logging secrets` + `backend/tests/setup.ts` + `e2e/global.setup.ts` |

---

## M9b Evidence

| Item | Status | Proof / Notes |
|---|---|---|
| Role RBAC & read-only pipeline/inventory settings endpoints | **PASS** | `backend/tests/m9b-settings.test.ts` → `allows Owner and Manager to read settings and blocks Agent and Marketing` & `keeps read-only pipeline and inventory views accessible only to Owner and Manager` |
| Stale-version `409` conflict guard | **PASS** | `backend/tests/m9b-settings.test.ts` → `rejects stale writes and foreign Origin mutations` |
| Team role update restricted to Owner-only | **PASS** | `backend/tests/m9b-settings.test.ts` → `keeps team role updates Owner-only` |
| Consent-notice audit stores version & SHA-256 hash only (never notice text) | **PASS** | `backend/tests/m9c-workflows.test.ts` → `stores consent notice version/hash only in audit_logs, keeps sent templates immutable by creating a new version, and preserves booking snapshots` |
| Sent templates immutable (edits create new version) | **PASS** | `backend/tests/m9c-workflows.test.ts` → `stores consent notice version/hash only in audit_logs...` |
| Booking snapshot stability across company branding/settings changes | **PASS** | `backend/tests/m9c-workflows.test.ts` → `stores consent notice version/hash only in audit_logs...` |
| Foreign-Origin rejection across M9a & M9b mutating routes | **PASS** | `backend/tests/m9c-workflows.test.ts` → `rejects foreign Origin across M9a and M9b mutating routes` |
| Inventory/booking policy mutations (`discount bps`, `hold hours`, `booking prefix`) | **READ-ONLY** | Exposed read-only via `GET /api/settings/inventory-booking` in M9b; no PATCH endpoint exists (`404`/no mutation schema). |

---

## Baseline Failure & Skipped Tests Root-Cause Table (Addition 4 & Addition 8)

### A. 10 Originally Failing Tests (+1 Unrun)

| Area | Test Name | Original Error | Classification | Fix Applied |
|---|---|---|---|---|
| **Backend (1/3)** | `automations-cron.test.ts:165` (`M6 SLA notifications`) | `slaNotifs.length <= 2` received `> 2` | **Data pollution** (parallel Vitest workers shared `royalcrm`) | Enabled `fileParallelism: false` in `backend/vitest.config.ts` and isolated to `royalcrm_test` |
| **Backend (2/3)** | `seed-reset` / `inventory-api` parallel runs | Concurrent `TRUNCATE`/hold lock collisions across parallel workers | **Data pollution** + **Environment/port isolation** | Serialized Vitest (`fileParallelism: false`), migrated all tests to `resetTestDatabase()` on `DATABASE_URL_TEST` |
| **Backend (3/3)** | `m9b-settings.test.ts:93` / `m9c-security.test.ts` *(observed during M9c stabilisation)* | Manager test returned `409`; `agent` `role-switch` returned `400`; `revoked session` returned `200` | **Data pollution** (`m9c-security` left users mutated) + **Real code regression** (`sessions.orgId` vs `users.orgId` mismatch in `security/service.ts` & `settings/service.ts`) | Added `resetTestDatabase()` in `m9c-security`/`m9b-settings`/`m9a-security` `beforeAll`/`afterAll`; fixed all 5 `sessions` queries in `security/service.ts` & `settings/service.ts` to scope via `users.orgId` |
| **E2E (1/7)** | `m0-foundation.spec.ts` (`login, app shell...`) | Timed out looking for `/Core Shell · M1\|Foundation · M0/` badge | **Wrong test expectation** (stale after M8 updated `/dashboard` badge to `Dashboard · M8`) + **Environment/port isolation** | Updated locator to match `Dashboard · M8` cleanly alongside isolated `4100`/`3100` ports |
| **E2E (2/7)** | `m1-seed-roles.spec.ts` (`demo role switcher...`) | Strict-mode collision on `getByText('80', { exact: true })` (matched KPI card + M8 Agent Leaderboard cell) | **Wrong test expectation** (M8 leaderboard table added a second `80` cell) | Scoped assertion to KPI card `.first()` |
| **E2E (3/7)** | `m2a-leads.spec.ts` | Lead table/drawer timeout/pollution under shared demo DB/port | **Data pollution** + **Environment/port isolation** | Moved spec to `_test` pool (`e2e/tests/test-db.ts`) & fixed isolated ports `4100`/`3100` (`reuseExistingServer: false`) |
| **E2E (4/7)** | `m2b-pipeline-csv.spec.ts` | Pipeline/CSV test collision with shared DB | **Data pollution** + **Environment/port isolation** | Isolated on `royalcrm_test` & dedicated ports; now passes unmodified |
| **E2E (5/7)** | `m3a-inventory.spec.ts` | Inventory holds corrupted by concurrent Vitest/demo DB mutations | **Data pollution** + **Environment/port isolation** | Isolated on `royalcrm_test` & dedicated ports; now passes unmodified |
| **E2E (6/7)** | `m3b-bookings.spec.ts` | Hardcoded `http://localhost:3000` PDF URLs & shared demo DB resets | **Environment/port isolation** + **Data pollution** | Updated URLs to `E2E_FRONTEND_URL` (`http://localhost:3100`) & `resetE2eTestDatabase()` |
| **E2E (7/7)** | `m4a-campaigns-landing.spec.ts` | Failed due to shared dev server & polluted landing/campaign rows | **Environment/port isolation** + **Data pollution** | Isolated `NEXT_DIST_DIR=.next-e2e` on `3100` + `4100` against `royalcrm_test` |
| **E2E (Unrun +1)** | Subsequent E2E spec aborted in baseline queue | Never executed after earlier spec/webserver port failure | **Environment/port isolation** | Fixed `4100`/`3100` port collision guard + `workers: 1`; all 23 E2E tests now run & pass |

### B. The 10 Originally Skipped Backend Tests (Why They Skipped)

- Zero files in `backend/tests/` contain `.skip()`, `it.skip()`, or `describe.skip()`, and **no security test is skipped**.
- When parallel Vitest workers previously ran `resetAndReseedDemoData()` concurrently against the shared `royalcrm` database (`fileParallelism` enabled), `TRUNCATE` / FK lock failures caused `beforeAll()` hooks in affected files to throw, which caused Vitest to report the **10** remaining `it()` cases inside those aborted `describe` blocks as skipped.
- With `fileParallelism: false` and `DATABASE_URL_TEST` isolation (`royalcrm_test`), **all 34 files / 148 backend tests execute with 0 skipped tests**.

---

## Gate Results (Latest Full Run on `royalcrm_test`)

1. **`npm run typecheck:all`:** **PASSED** (0 errors across backend and frontend).
2. **`npm run lint:all`:** **PASSED** (0 errors across backend and frontend).
3. **`npm run test:all`:** **PASSED**
   - Backend Vitest: **34 files passed, 148 tests passed, 0 failed, 0 skipped** (`fileParallelism: false`, `royalcrm_test`).
   - Frontend Vitest: **3 files passed, 9 tests passed, 0 failed, 0 skipped**.
4. **`npm run build:all`:** **PASSED** (backend `tsc -p tsconfig.build.json` + Next.js 16.5.1 Turbopack build).
5. **`npm run test:e2e`:** **PASSED** (**23 / 23 tests passed** across 13 specs, `workers: 1`, fixed ports `4100` / `3100`, `royalcrm_test`).
6. **`npm --prefix backend audit --omit=dev`:** Exited `0` (notes 4 moderate vulnerabilities solely inside `drizzle-kit` -> `@esbuild-kit/*` -> `esbuild <=0.24.2`, which is in `devDependencies`, never shipped in runtime bundle).
7. **`npm --prefix frontend audit --omit=dev`:** **PASSED** (0 vulnerabilities).
8. **`git ls-files "*env*"`:** Only `backend/.env.example`, `backend/src/config/env.ts`, `backend/tests/env.test.ts`, `frontend/.env.example`, `frontend/src/lib/env.ts` (zero secrets committed).

---

## Demo Database Counts Verification (`BEFORE` vs `AFTER` Full Test Suite)

Both runs executed `npm run db:counts` directly against demo database `royalcrm`:

```text
Database: royalcrm (IDENTICAL BEFORE & AFTER)
accounts=9
ad_spend_daily=458
audit_logs=24
automation_rules=8
automation_runs=65
booking_installments=55
booking_sequences=1
bookings=19
campaigns=9
capi_events=27
consent_records=480
contact_identities=480
contacts=478
conversation_reads=241
conversations=40
creatives=11
data_requests=0
document_sequences=0
documents=0
event_registrations=48
events=8
integration_events=10
integration_status=5
inventory_holds=11
landing_pages=5
layouts=3
lead_events=904
leads=478
message_templates=8
messages=157
notifications=20
organizations=1
parcels=24
payments=30
plots=458
projects=4
public_submission_rate_limits=0
rate_limits=1
saved_replies=6
saved_views=2
scheduled_jobs=61
sessions=2248
settings=17
simulated_meta_leads=1
site_visits=70
tasks=165
teams=3
users=11
verifications=0
visit_feedback=41
```

Repeat `db:seed` x2 on `royalcrm_test` also produced identical domain counts (`users=9`, `projects=4`, `plots=458`, `parcels=24`, `activeHolds=11`, `campaigns=8`, `creatives=11`, `adSpendRows=450`, `landingPages=5`, `leads=480`, `bookings=19`, `installments=55`, `payments=30`, `conversations=40`, `messages=156`, `templates=8`, `savedReplies=6`, `events=8`, `visits=70`, `integrationEvents=10`, `capiEvents=28`, `automationRules=8`, `automationRuns=20`).

---

## Fresh-Database Migration Commands

Demo database (`royalcrm`):
```powershell
Set-Location C:\Users\ayush\RoyalCRM
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
npm --prefix backend run db:seed
```

Test database (`royalcrm_test`, as `postgres` superuser if `royalcrm_app` lacks `CREATEDB`):
```sql
CREATE DATABASE royalcrm_test OWNER royalcrm_app;
\c royalcrm_test
GRANT ALL ON SCHEMA public TO royalcrm_app;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```
Then migrate & seed `_test`:
```powershell
Set-Location C:\Users\ayush\RoyalCRM
$env:DATABASE_URL_TEST="postgresql://<user>:<password>@localhost:5432/royalcrm_test"
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
```
