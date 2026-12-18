# Royal CRM Status

Updated: 2026-12-18 (M9c Verification and Stabilisation Complete)

## M9c Verification & Stabilisation Summary

Milestone **M9c** added no new CRM user features; it locked test execution to isolated `DATABASE_URL_TEST` (`_test` suffix), fixed parallel/port collisions (`4100` backend / `3100` frontend, `workers: 1`, `fileParallelism: false`), closed full-schema PII anonymisation and session-revocation gaps, added missing named tests for M9a & M9b, updated CI to validate migrations + all tests against `_test`, and verified zero mutation on demo database `royalcrm`.

### Verified Gates (Latest Run)

- `npm run typecheck:all`: **PASS** (backend + frontend `tsc --noEmit`)
- `npm run lint:all`: **PASS** (backend + frontend ESLint + boundary rules)
- `npm run test:all`: **PASS**
  - Backend Vitest: **34 files passed, 148 tests passed, 0 failed, 0 skipped** (`royalcrm_test`, serial)
  - Frontend Vitest: **3 files passed, 9 tests passed, 0 failed, 0 skipped**
- `npm run build:all`: **PASS** (backend build + Next.js 16.5.1 production build)
- `npm run test:e2e`: **PASS** (**23 / 23 Playwright tests passed** across `m0`–`m9c`, `workers: 1`, fixed ports `4100` & `3100`, `NEXT_DIST_DIR=.next-e2e`)
- `npm run db:counts` on demo DB `royalcrm`: **IDENTICAL BEFORE & AFTER** all Vitest & Playwright suites (50 public tables verified)
- `npm --prefix backend audit --omit=dev` / `npm --prefix frontend audit --omit=dev`: Backend reports only dev/build `drizzle-kit` (`esbuild <=0.24.2`, not runtime); Frontend `0` vulnerabilities.
- `git ls-files "*env*"`: Zero real `.env` secrets committed.

### Key Fixes Landed in M9c

1. **Test Database & Port Isolation:**
   - `backend/src/db/client.ts`, `backend/src/db/test-db.ts`, `backend/src/db/seed/reset.ts`, `backend/tests/setup.ts`, `e2e/global.setup.ts`, and `e2e/playwright.config.ts` enforce `DATABASE_URL_TEST` ending in `_test` in test contexts without ever falling back to `DATABASE_URL`, log database name only, check ports `4100`/`3100` are unused (`reuseExistingServer: false`), and isolate Playwright's Next.js build dir (`.next-e2e`).
2. **Real Security Regression Fixed (Better Auth `sessions.orgId`):**
   - `listSessions`, `revokeSession`, `revokeAllSessions`, and `offboardAgent` in `backend/src/modules/security/service.ts` plus `patchTeamRole` in `backend/src/modules/settings/service.ts` previously filtered `sessions.orgId = user.orgId`, missing Better Auth sessions with `sessions.orgId = NULL`. Fixed to scope by `users.orgId` join / verified user IDs so session listing and instant revocation reliably return `401`.
3. **Full-Schema PII Inventory, Canary Scan & Free-Text Input Hardening:**
   - `backend/src/modules/governance/pii.ts`, `bookings/schemas.ts`, `leads/schemas.ts`, `inventory/schemas.ts`, `inbox/schemas.ts`, `audit/routes.ts`, `security/schemas.ts`, and `settings/schemas.ts` reject phone-number-like and email-like strings across financial & workflow reason fields and restrict `payments.reference_no` to `[A-Za-z0-9/_-]+`.
   - `anonymiseLead()` now also scrubs `leads.lostReason`/`lostNote`, `siteVisits.pickupPoint`/`vehicleNotes`, `bookings.discountReason`/`cancelReason`, `consentRecords` evidence fields, `automationRuns`, and `dataRequests.subjectName`.
   - `backend/tests/m9c-pii.test.ts` classifies **every** `text`, `varchar`, `json`, `jsonb`, and `ARRAY` column discovered via `information_schema.columns` with written reasons and scans every table post-anonymisation for planted canaries.
   - Booking, payment, cancel, hold-release, CSV-export, and Lost-reason dialogs state `"Do not enter personal data..."`.
4. **Test Assertion Corrections Documented:**
   - `e2e/tests/m0-foundation.spec.ts:117`: Updated badge regex from `/Core Shell · M1|Foundation · M0/` to `/Dashboard · M8|Core Shell · M1|Foundation · M0/` to match M8's `/dashboard` header update (`74f5d41`).
   - `e2e/tests/m1-seed-roles.spec.ts:106`: Scoped KPI card lookup `getByText("80", { exact: true }).first()` because M8's Agent Leaderboard table legitimately also displays `80` in a table cell.
   - `e2e/tests/m9c-settings-security.spec.ts`: Used separate Playwright API request contexts (`agentApi` & `ownerApi`) and queried `/api/session` for exact target `agentUser.id` so shared cookies could not mask session revocation.

Full test-by-test evidence, root-cause classification table, and before/after table counts are recorded in [`docs/m9-evidence.md`](./m9-evidence.md). Next milestone: **M10** (awaiting user `"continue"`).
