# Royal CRM Status

Updated: 2026-12-17

## M9a Security Centre

The M9a Security Centre implementation is present in commit `a64689a`.

### Verified

- Typecheck: passed for backend and frontend.
- Lint: passed for backend and frontend.
- Build: passed for backend and Next.js frontend.
- Frontend Vitest: 3 files / 9 tests passed in the most recent standalone run.
- Frontend dependency audit: 0 vulnerabilities.
- Two consecutive demo seed runs produced identical baseline domain counts.

### Open or unverified

- Backend Vitest: 29 files passed, 1 failed; 126 tests passed, 1 failed.
  The failure is the M6 SLA notification-count assertion in
  `backend/tests/automations-cron.test.ts:165`.
- Playwright: 15 passed, 7 failed across 22 tests.
- Backend dependency audit: 4 moderate esbuild/drizzle-kit vulnerabilities.
- M9a named tests are incomplete. The existing
  `backend/tests/m9a-security.test.ts` covers only RBAC overview/sessions/policy
  behavior.
- Missing coverage includes revoked-session 401, deactivated-user 401,
  consent revoke integration, offboarding idempotency/atomicity/lockout,
  anonymisation canaries, data-request lifecycle/export, policy mutation tests,
  audit export tests, lead-view deduplication, security alerts, failed-login
  tests, and M9a Playwright scenarios.
- A count of every public PostgreSQL table was not completed in this run.
- `DATABASE_URL_TEST` support exists, but actual separation of mutating tests
  was not proven in the environment.

## M9.5/M8.5

No `docs/status.md` or M8.5 status artifact existed at the start of M9a.
M8.5 completion remains not confirmed.

## M9b Settings Workspace

Updated: 2026-12-17

### Implemented

- Settings APIs for team roles, templates, assignment/SLA, and public branding.
- Read-only pipeline/source/lost-reason and inventory/booking/unit views.
- Owner/Manager server authorization and Agent/Marketing 403 behavior.
- Stale section-version 409 handling and foreign-Origin 403 coverage.
- Team-role session revoke, open-resource guard, race-safe Owner locking and
  promotion confirmation.
- Template sent-record immutability/versioning schema support.
- Booking, RERA, and acknowledgement terms snapshot columns.
- `0013_m9b_template_versions.sql` and
  `0014_m9b_booking_snapshots.sql` migrations.

### Gate Results

- Typecheck: passed.
- Lint: passed.
- Build: passed.
- Targeted M9b Vitest: 1 file / 4 tests passed.
- Full backend/frontend Vitest: 4 backend test files failed, 27 passed;
  3 backend tests failed, 127 passed, 1 skipped. Frontend did not run in this
  failed root gate.
- Playwright: 12 passed, 9 failed, 1 did not run across 22 tests.
- Backend npm audit: 4 moderate esbuild/drizzle-kit vulnerabilities.
- Frontend npm audit: 0 vulnerabilities.
- Two `db:seed` runs after the reset attempt produced identical baseline
  domain counts. The explicit `seed-reset` npm-script invocation did not pass
  the confirmation argument; seed reset was not performed.

### Remaining M9b/M9a Open Items

- Add and run a race-test where two Owner demotions/deactivations execute in
  parallel.
- Add and run open-resource deactivation tests for leads/tasks/conversations/
  holds/future visits.
- Add template sent/edit/version tests and category-Owner tests.
- Add discount/hold limit enforcement tests and prefix collision tests.
- Add M9b Playwright screenshots for Owner and Manager states.
- Confirm full `DATABASE_URL_TEST` isolation across every mutating test.
