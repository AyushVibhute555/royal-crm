# M9c Verification and Stabilisation Plan

## Objective

M9c adds no CRM features. It verifies M9a/M9b, fixes test isolation and real
failures, closes PII/anonymisation gaps, and makes named evidence complete.
M9c stops before M10.

## Sources

- `AGENTS.md`
- `docs/m9-evidence.md`
- `docs/status.md`
- `docs/architecture.md`
- `PROJECT_SPEC.md`
- Existing M9a/M9b implementations

## Non-negotiable Constraint

Do not skip, delete or weaken existing tests. If a test assertion is wrong,
fix the test only after identifying the actual contract bug or data-pollution
cause, and explain the correction in `docs/status.md`.

No new runtime or test dependency is added by M9c without approval.

## Current Evidence Baseline

The current evidence is not green:

- Backend: 5 test files failed, 26 passed; 3 tests failed, 118 passed,
  10 skipped.
- Frontend: 3 files passed, 9 tests passed when run separately.
- Playwright: 14 passed, 7 failed, 1 did not run across 22 tests.
- Backend npm audit: 4 moderate esbuild/drizzle-kit vulnerabilities.
- Frontend npm audit: 0 vulnerabilities.
- Both `drizzle-kit` and esbuild tooling chains are currently dev/build
  tooling concerns, not runtime dependencies.
- Existing tests still reference `DATABASE_URL` directly and many mutating
  suites reset the demo database.

## Phase A: Test Database Isolation

### 1. Database client enforcement

Update `backend/src/db/client.ts` and environment handling so test execution
cannot fall back to `DATABASE_URL`.

Rules:

- In `NODE_ENV=test`, or Vitest/Playwright process context, require
  `DATABASE_URL_TEST`.
- Refuse startup if `DATABASE_URL_TEST` is missing.
- Refuse startup if the test database name does not end in `_test`.
- Log only the database name.
- Never log host, username, password or connection string.
- Production/development continues to require `DATABASE_URL`.
- Export a single test-database-name helper for logs and assertions.

Add unit tests for:

- missing test URL
- test URL without `_test` suffix
- database name only in startup log
- no fallback to `DATABASE_URL`

### 2. Vitest global setup

Add Vitest global setup that:

- validates `DATABASE_URL_TEST`
- migrates the test database
- reseeds the test database
- fails if the test database name is not `_test`

Every Vitest mutating suite must use `getDb()` and inherit
`DATABASE_URL_TEST`; no suite may extract or reset `DATABASE_URL`.

Replace direct reset helpers and direct database-name reads in tests with a
test-database helper that:

- reads `DATABASE_URL_TEST`
- verifies `_test`
- logs only the name
- resets/reseeds the test DB only

### 3. Playwright isolation

Update `e2e/playwright.config.ts` to:

- load `DATABASE_URL_TEST`
- refuse the demo database
- run backend on a dedicated test port
- run frontend on a dedicated test port
- forward `BACKEND_URL` to the test backend
- use test-only env values
- reset/reseed before mutating spec files
- reset/reseed after mutating spec files
- never use existing demo servers

Separate ports should not collide with normal local dev:

- test backend: dedicated port
- test frontend: dedicated port

The exact ports will be chosen in implementation and documented.

### 4. README

Document:

- test database naming requirement
- migration/seed setup
- Vitest setup
- Playwright setup
- reset safety
- database-name-only logging

### 5. Test serialization and fixed Playwright ports

- Vitest must run with `fileParallelism: false`.
- Playwright must run with `workers: 1`.
- Fixed test ports: backend `4100`, frontend `3100`.
- Playwright must document these ports and set `reuseExistingServer: false`.
- Playwright must fail if either fixed port is occupied rather than attaching to
  a running server.
- When isolated processes are used, no mutating suite may share state through
  a demo database.

### 6. Demo-count verification

- Run `npm run db:counts` against the demo database before and after the full
  test run.
- The two full-table count sets must be identical.
- M9c reporting includes both count snapshots.

## Phase B: Diagnose Existing Failures

Run `test:all` and `test:e2e` against the test database after isolation.
For every backend failure and every E2E failure, record:

| Area | Test name | Error | Classification | Fix |
|---|---|---|---|---|

Classify only as:

- data pollution
- environment/port isolation
- real code regression
- wrong test expectation, with explanation

### Backend baseline

At minimum diagnose the following current failures:

- `M6 Integration: Automations Engine, Cron Tick, Concurrency, SLA &
  Notifications`
- The current seed-reset fixture if it fails
- The inventory concurrency fixture if it fails
- Any additional backend failure revealed after isolation

Do not change assertions until the root cause is verified.

### Playwright baseline

Diagnose all current failures:

- M0 login/app shell test
- M1 role-switch test
- M2a leads tests
- M2b pipeline/CSV test
- M3a inventory tests
- M3b booking test
- M4a campaigns/landing test
- the test that did not run

For each failure identify whether it is stale session state, demo/test DB
pollution, port reuse, seed timing, or a real UI/API regression.

Then fix code/test fixture only after the root cause is established.

## Phase C: Close PII and Anonymisation Gaps

### Schema PII inventory

Scan `backend/src/db/schema/**/*.ts` and build a test inventory of every column
that can hold personal data. A PII candidate includes names such as:

- name
- phone
- email
- address
- city/locality
- body/text/description/notes
- metadata/payload/raw payload
- IP/user-agent/identity IDs

The test will enumerate:

- table
- column
- handling action
- exempt reason

No table/column may be omitted unless explicitly exempt with a reason.

Handled tables must include at least:

- `contacts`
- `contact_identities`
- `leads`
- `lead_events`
- `tasks`
- `notes` where represented in lead events/tasks
- `conversations`
- `messages`
- `visit_feedback`
- `site_visits`
- `event_registrations`
- `saved_views`
- `documents`
- `integration_events`
- `capi_events`
- `consent_records`
- `notifications`
- `bookings`/buyer display reference
- `audit_logs`

### Anonymisation implementation

Extend anonymisation so it scrubs:

- lead and contact PII
- contact identities
- lead events and lead_event metadata
- task title/description
- note text
- conversation preview/identity fields
- message body/rendered variables/media metadata
- visit feedback and site-visit free text
- event registration attendee name/phone
- saved-view filters
- document metadata and names
- integration payload/error/metadata
- CAPI payload/identity fields
- consent PII/evidence fields
- notification title/body/link
- booking buyer name as a reference
- any additional PII column found by the inventory scan

Keep bookings and payments:

- booking/payment referential keys
- financial history
- immutable audit relation

Replace buyer display with a reference such as `Buyer [lead reference]`, never
delete financial rows.

### Audit PII guarantee

Add a planted-canary test proving:

- `audit_logs` contains no raw canary
- `lead_events.metadata` contains no raw canary
- existing PII guard logic prevents future raw PII in audit metadata

The test may inspect JSONB and text columns.

### 2. Universal canary scan

- Discover every table and text/JSON-like column dynamically using
  `information_schema.columns`.
- Classify EVERY discovered text/JSON column across the entire `public` schema
  in the PII inventory with a written reason (`scrubbed`,
  `retained_safe_reference`, or `exempt_non_lead_pii`). The PII-inventory test
  must fail whenever any text or JSON column exists without classification.
- Plant a unique canary string across lead/contact and workflow/communication
  tables before anonymisation, run `anonymiseLead()`, and scan every text and
  JSON/JSONB column across all tables for the canary.
- Only an explicit allow-list with written reasons (for example retained
  non-personal booking references) may match post-anonymisation.
- Classify and harden financial/workflow free-text columns as PII risks:
  `payments.reason`, `payments.reference_no`, `bookings.discount_reason`,
  `bookings.cancel_reason`, `leads.lost_reason`, `leads.lost_note`,
  `inventory_holds.release_reason`, and audit/export/governance reasons.
- Restrict `payments.reference_no` (both booking token and subsequent payment
  recordings) to a safe alphanumeric/delimiter character set (`^[A-Za-z0-9/_-]+$`)
  and reject phone-number-like and email-like text.
- Reject phone-number-like and email-like text server-side in every free-text
  reason field across bookings, payments, lost reasons, hold releases, exports,
  security actions, and settings changes.
- UI copy must clearly state `"Do not enter personal data"` next to free-text
  reasons, notes, and payment references.

### M9a offboarding protection

Verify M9a offboarding:

- caller cannot offboard itself
- last Owner cannot be deactivated/demoted
- target row locks and organization Owner lock are race-safe
- repeated offboarding is idempotent

## Phase D: Missing Named Tests

The M9c suite must add and pass named tests for:

### M9a security

1. Consent revoke blocks the next marketing send and automation.
2. Revoked session cookie returns 401 on next call.
3. Deactivated user with valid cookie returns 401.
4. Offboarding forced-failure midway leaves leads/conversations/tasks/holds/
   visits/sessions/user unchanged.
5. Agent resigns Playwright scenario.
6. Parallel two-Owner demotion leaves at least one active Owner.
7. Refusal to deactivate/demote a user owning open leads, tasks,
   conversations, holds or future visits.
8. Promotion to Owner requires reason and typed confirmation and revokes
   sessions.
9. Data-request create/approve/execute/due-date/export lifecycle.
10. Canary anonymisation across every PII table.
11. Audit export: Owner-only, reason required, 5,000-row cap, formula-safe,
    export itself audited.
12. Security alerts and failed-login logging.

### M9b settings

1. Consent-notice audit stores version/hash only, never text.
2. Bounds tests for every editable settings field:
   - team role values
   - template name/category/language/body/variables
   - assignment strategy/SLA/working-hours
   - public number/notice/company/palette
   - any implemented editable discount/hold/payment/prefix/unit policy
3. Sent templates are immutable and edits create a new version.
4. Booking-prefix change creates no duplicate numbers and leaves existing
   bookings unchanged.
5. Booking snapshot remains unchanged after company/RERA/terms settings change.
6. Foreign-Origin matrix across every M9a/M9b mutating route.

Where M9b sections remain read-only, tests prove no update route exists and no
mutation field accepts a value.

## Phase E: Dependency and Repository Housekeeping

### Dependency placement

Confirm:

- `drizzle-kit` is in backend devDependencies.
- `esbuild` is not an application/runtime dependency.
- Vulnerable esbuild tooling is only dev/test tooling.

Do not run `npm audit fix --force` because it may introduce a breaking
Drizzle downgrade. Document remaining audit findings unless the existing pinned
tooling can be upgraded safely.

### db:counts

Add a package script to count every public table:

- backend `db:counts`
- script uses test or target database according to environment
- refuses demo DB under test/test context
- outputs `table=count`
- never prints a URL or credentials

Run `db:seed` twice and prove every table count is identical.

### Migration commands

Document exact fresh-database commands for:

- demo database
- test database
- migration plus seed

## Phase F: Reporting and Gates

Update `docs/m9-evidence.md` and `docs/status.md` with real results:

- List the 10 originally skipped backend tests with exact reasons and prove no
  security test is skipped.
- Include the complete root-cause table for all 10 originally failing tests
  (3 backend and 7 E2E, plus the 1 E2E test that did not run), explicitly
  identifying which were real code regressions vs isolation/pollution issues.
- Run `npm run db:counts` against the demo database (`royalcrm`) before and
  after running the full test suite and include both snapshots proving counts
  are identical.
- Verify `.github/workflows/ci.yml` runs migrations and ALL tests (backend,
  frontend, and Playwright E2E) against a Postgres service whose database name
  ends in `_test`.

Every M9a/M9b/M9c item must be:

- PASS with test name and file
- MISSING with reason
- FAILING with error and root-cause classification

Run:

1. `npm run typecheck:all`
2. `npm run lint:all`
3. `npm run test:all`
4. `npm --prefix frontend test`
5. `npm run build:all`
6. `npm run test:e2e`
7. `npm --prefix backend audit --omit=dev`
8. `npm --prefix frontend audit --omit=dev`
9. Seed twice and run `db:counts`
10. `git ls-files "*env*"` secret check

Do not claim a gate passed unless it was run.

## Commit

Commit only M9c as:

```text
M9c: verification and stabilisation
```

Stop after M9c. Do not start M10.
