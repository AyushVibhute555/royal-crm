# M9a Evidence Report

Recorded: 2026-12-17

## Summary

- Implementation commit: `a64689a feat(m9a): security centre`
- Evidence standard: test name plus file, or direct code reference.
- MISSING means no passing named test or completed gate proves the item.

## 1. Consent revoke-only behavior

- **Proof of revoke-only PATCH schema:** `revokeConsentBodySchema` at
  `backend/src/modules/security/schemas.ts:24-27` accepts only
  `status: "revoked"`.
- **Proof of Owner/Manager route:** `backend/src/modules/security/routes.ts:82-87`
  allows `owner_admin` and `manager`.
- **Proof of revocation:** `revokeConsent()` at
  `backend/src/modules/security/service.ts:142-166` updates the record to
  `revoked`.
- **Marketing-send and automation behavior:** existing send paths query
  consent immediately and call `evaluateConsentForMessage()`:
  `backend/src/modules/inbox/send.service.ts:219-229`,
  `backend/src/modules/inbox/send.service.ts:465-476`, and
  `backend/src/automation/actions.ts:123-134`.
- **Named unit evidence for revoked consent:** MISSING. There is no M9a test
  that PATCHes revoked and proves the next marketing send or automation is
  blocked. The existing `inbox-rules` test covers generic revoked consent in
  `backend/tests/inbox-rules.test.ts:134-148`, but not the M9a PATCH or
  immediate integration.

## 2. Session revocation and deactivation

- **Cookie caching:** `backend/src/auth/index.ts:41-46` explicitly sets
  `cookieCache.enabled: false`.
- **Immediate session check:** `backend/src/middleware/session.ts:37-57`
  verifies that the Better Auth session row still exists and that
  `users.is_active` is true on every `getRequestSession()` call.
- **401 behavior:** `backend/src/middleware/session.ts:93-101` returns
  authentication 401 for a missing/revoked/deactivated account.
- **Session list and revoke:** `backend/src/modules/security/routes.ts:43-63`
  and `backend/src/modules/security/service.ts:38-102`. The list selects ID,
  user, role, IP, user agent, timestamps and never selects a token.
- **Owner-only sessions:** route at
  `backend/src/modules/security/routes.ts:43-45` requires `owner_admin`.
- **Revoked-session test:** MISSING.
- **Deactivated-user test:** MISSING.
- **Named session API token test:** MISSING.
- **Named 403 test for sessions API:** `keeps sessions and policy owner-only`
  in `backend/tests/m9a-security.test.ts:65-82` proves Manager, Agent and
  Marketing cannot call the sessions route. It does not prove an empty token
  response shape.

## 3. Offboarding

- **Transaction and reassignment:** `offboardAgent()` uses
  `db.transaction(...)` in `backend/src/modules/security/service.ts:168-273`.
  It updates deactivation/sessions, leads, conversations, open tasks,
  active holds and future scheduled visits.
- **Active replacement/unassigned pool:** lines 188-231.
- **Last Owner/self-lockout protections:** MISSING. The code rejects
  offboarding the caller but does not verify the last Owner or demotion.
- **Idempotency:** MISSING. There is no idempotency key or repeat-result
  test.
- **Forced mid-failure atomicity:** MISSING. No forced-failure test exists.
- **Named Playwright agent-resigns scenario:** MISSING.

## 4. Anonymisation and data removal

- **Typed confirmation:** `backend/src/modules/security/schemas.ts:36-40`
  and `backend/src/modules/security/service.ts:275-283` require
  `confirmation === "ANONYMISE"`.
- **Handled personal-data code:** `anonymiseLead()` updates:
  contacts and identities; lead fields; consent records; inventory holds;
  tasks; lead events; messages; conversations; visit feedback; CAPI events;
  integration events. Code: `backend/src/modules/security/service.ts:284-368`.
- **Remaining table/column list not proven by implementation or tests:**
  MISSING for `documents`, `event_registrations`, `saved_views`,
  `notifications`, and full JSON canary scrubbing outside the updated tables.
- **Canary test across personal-data tables:** MISSING.
- **Booking/payment retention:** code does not update booking or payment
  tables in `anonymiseLead()`, but no named test proves retention.
- **Audit PII safety:** code writes IDs and generic action text in
  `deletion_requested`/`deletion_executed`, at
  `backend/src/modules/security/service.ts:351-368`. No audit PII scan or
  named test proves existing/future audit rows contain no PII values.

## 5. Data requests and export

- **Request lifecycle code:** create/list/approve/execute at
  `backend/src/modules/security/service.ts:532-631`.
- **Routes:** `backend/src/modules/security/routes.ts:134-178`.
- **Due date:** `subject_reference`, `reason`, `dueAt`, status and timestamps
  in `backend/src/db/schema/governance.ts:180-225`.
- **JSON export:** `exportDataRequest()` at
  `backend/src/modules/security/service.ts:633-671`.
- **Named create/approve/execute/due-date/export tests:** MISSING.

## 6. Policy settings

- **Owner-only PATCH:** `backend/src/modules/security/routes.ts:115-120`.
- **Zod allow-list:** `backend/src/modules/security/schemas.ts:2-18`.
- **Old/new audit:** `backend/src/modules/security/service.ts:418-457`.
- **Weakening confirmation:** `backend/src/modules/security/service.ts:410-417`
  requires `WEAKEN SECURITY`.
- **Marketing never unmasked:** no code field is exposed to marketing
  contacts, and marketing role remains `contactVisibility: never` in
  `backend/src/middleware/authz.ts:45-82`.
- **Named policy tests:** MISSING except the RBAC 403 test
  `keeps sessions and policy owner-only` at
  `backend/tests/m9a-security.test.ts:65-82`.

## 7. Audit export and lead view deduplication

- **Owner-only audit export:** `backend/src/modules/audit/routes.ts:27-70`
  requires `owner_admin`.
- **Reason:** Zod body requires a reason.
- **5,000-row cap:** `limit: 5000`, and `.slice(0, 5000)`.
- **Formula-safe cells:** prefix with apostrophe for `=`, `+`, `-`, `@`.
- **Export audited:** `recordAuditLog()` action `export`.
- **Named audit export test:** MISSING.
- **Lead view deduplication:** code at
  `backend/src/modules/leads/service.ts:296-327` queries an existing
  `lead_viewed` record in the previous 10 minutes.
- **Deduplication test:** MISSING.
- **Append-only indicator:** `appendOnly: true` is returned by
  `backend/src/modules/audit/controller.ts:39-44`; the PostgreSQL trigger is
  at `backend/drizzle/0001_audit_logs_append_only.sql`.
- **Named trigger check test:** existing E2E test:
  `audit_logs blocks UPDATE and DELETE via database trigger...` in
  `e2e/tests/m1-seed-roles.spec.ts:50-86`.

## 8. Security alerts and failed-login logging

- **Alert rules:** `backend/src/modules/security/service.ts:488-525`
  covers reveal volume and login review. Failed login and bulk export/deactivated
  access alert rules are not all implemented in that function.
- **Alert routes:** `backend/src/modules/security/routes.ts:123-132`.
- **Failed-login logging:** `backend/src/modules/auth/controller.ts:73-109`
  logs authentication failures, and demo role failure is logged near
  `backend/src/modules/auth/controller.ts:181-201`.
- **Named alert test:** MISSING.
- **Named failed-login test:** MISSING.

## 9. Test database separation

- **Environment support:** `DATABASE_URL_TEST` is in
  `backend/src/config/env.ts:28-31`, `backend/.env.example`, and
  `backend/src/db/client.ts:10-18` selects it for `NODE_ENV=test`.
- **Named M9a test:** `backend/tests/m9a-security.test.ts:22-82`.
- **Proof that actual mutating tests use the test DB:** MISSING. No
  `DATABASE_URL_TEST` value was configured or verified in the environment,
  and the test suite used existing database setup. The db client falls back
  to `DATABASE_URL` when `DATABASE_URL_TEST` is absent.

## Gate Results

### `npm run typecheck:all`

PASSED. Backend and frontend `tsc --noEmit` completed successfully.

### `npm run lint:all`

PASSED. Backend and frontend ESLint completed successfully.

### `npm run test:all`

FAILED in the backend portion:

- Backend: 29 files passed, 1 failed; 126 tests passed, 1 failed.
- Failure:
  `M6 Integration: Automations Engine, Cron Tick, Concurrency, SLA & Notifications`
  in `backend/tests/automations-cron.test.ts:165`
- Frontend portion did not run because the root script stopped after the backend
  failure.

Frontend Vitest was not rerun after the failure in this run. The immediately
preceding real frontend test run was 3 files / 9 tests passed.

### `npm run build:all`

PASSED. Backend build and Next.js build completed successfully.

### `npm run test:e2e`

FAILED:

- Running 22 Chromium tests.
- 15 passed, 7 failed.
- Failures: one M0 login/UI test, one M1 role-switch test, two M2a tests,
  one M2b CSV test, and two M3a inventory tests.

No M9a Playwright test exists.

### `npm --prefix backend audit --omit=dev`

FAILED audit threshold:

- 4 moderate vulnerabilities.
- Vulnerability chain is esbuild/drizzle-kit tooling.

### `npm --prefix frontend audit --omit=dev`

PASSED:

- 0 vulnerabilities.

## Seed Verification

Two consecutive `npm run db:seed` runs from `backend/` completed with identical
baseline counts:

```text
users=9
projects=4
plots=458
parcels=24
activeHolds=11
campaigns=8
creatives=11
adSpendRows=450
landingPages=5
leads=480
bookings=19
installments=55
payments=30
conversations=40
messages=156
templates=8
savedReplies=6
events=8
visits=70
integrationEvents=10
capiEvents=27
automationRules=8
automationRuns=20
```

A separate count of every public table was not completed in this run.

## Fresh Empty Database Migration Commands

Create an empty PostgreSQL database, point `DATABASE_URL` to it, then run:

```powershell
Set-Location C:\Users\ayush\RoyalCRM
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
```

For a test database:

```powershell
Set-Location C:\Users\ayush\RoyalCRM
$env:DATABASE_URL="$env:DATABASE_URL_TEST"
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
```

Then verify all migrations and a clean reseed:

```powershell
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
npm --prefix backend run db:seed
```

For the CLI reset:

```powershell
Set-Location C:\Users\ayush\RoyalCRM\backend
npx tsx scripts/seed-reset.ts --confirm=royalcrm
```

Do not run reset or migration validation against a demo database when
`DATABASE_URL_TEST` is available.
