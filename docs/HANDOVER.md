# Royal Infra Realty CRM — Complete Project Handover & Engineering Guide

> **Audience:** Incoming coding agents (GitHub Copilot Coding Agent, engineers) taking over delivery from Milestone **M7** through **M10**.  
> **Repository Root:** `RoyalCRM/`  
> **Current Branch & HEAD:** `main` @ `8061447` (`M7: site visits, events, public QR check-in and ROI`)  
> **Authoritative Spec & Rules:** Always read [`PROJECT_SPEC.md`](../PROJECT_SPEC.md), [`.agents/rules/project-rules.md`](../.agents/rules/project-rules.md), and [`docs/architecture.md`](./architecture.md) alongside this document before modifying any code.

---

## 1. Executive Summary

**Royal Infra Realty CRM** is a custom, security-first, zero-cost real estate lead-generation and sales operations CRM built for **Royal Infra Realty** (a Bengaluru-based developer selling residential plotted layouts and managed farmland in Bengaluru, Mysuru, Gadag, and Gundlupet).

### Why This CRM Exists (Business & Security Narrative)
1. **Data Ownership & Leak Prevention:** The client previously suffered lead leakage on a third-party SaaS CRM. Every sensitive workflow (phone/email visibility, agent scoping, export approval, append-only audit logs, consent ledger, and instant session revocation) is enforced **server-side** in Fastify + PostgreSQL.
2. **Real vs. Simulated Transparency:** Paid/approval-gated channels (Meta Lead Ads, LinkedIn Lead Gen, Instagram/Messenger, Meta CAPI, Ad Spend Sync) operate behind clean TypeScript adapter interfaces and **honestly display** `Live`, `Simulated`, or `Not connected` badges—never mislabelling simulated features as live.
3. **Zero Cost & Zero External Paid Services:** Runs purely on open-source software and free hosting tiers (local PostgreSQL 18 / Neon, Netlify free, Render free, or Docker Compose VPS). **No paid APIs and no real AI API calls in Phase 1** (only one static preview screen in M10).

### Delivery Status at Handover

| Milestone | Scope | Git Commit | Status |
|---|---|---|---|
| **M0** | Foundation, Drizzle schema v1, Better Auth (public sign-up disabled, login rate-limited), design tokens, shell | `f4eeafa` | Complete |
| **M1** | RBAC permission matrix, API masking serializer, append-only `audit_logs` trigger, deterministic seed, demo role switcher | `cbf1bd6` | Complete |
| **M1.5** | Split workspace into `/frontend` (Next.js 16) + `/backend` (Fastify 5), ESLint boundaries, OpenAPI sync, Docker/CI/docs | `e88850f` | Complete |
| **M2a** | Leads core: filterable/paginated table, saved views, quick-view drawer, tasks/notes/timeline, `pg_trgm` dedupe/merge, rule scoring, 25/day contact reveal quota | `cdec286` | Complete |
| **M2b** | Kanban pipeline (`dnd-kit`, Lost reason guard, Booked restrictions) + in-memory Excel-safe CSV import & CSV-injection-safe export | `bd41533` | Complete |
| **M3a** | Inventory & holds: SVG interactive plot board, farmland parcels, unit conversions (`sq ft` canonical), advisory-locked 48h holds, lazy/cron expiry | `d834c33` | Complete |
| **M3b** | Bookings, append-only payments + full reversals, immutable milestones, Indian number-to-words & Noto Sans OFL PDF generation | `0f84a63` | Complete |
| **M4a** | Campaigns, creative attribution, `ad_spend_daily` paise ledger + CSV import, JSON landing-page builder, `/lp/[slug]` SSR + QR + abuse hardening | `ed056b2` | Complete |
| **M4b** | Raw-body HMAC webhooks (Meta Lead Ads, LinkedIn simulated), `integration_events` viewer/replay/purge, Integrations Hub, simulated Meta CAPI | `99baced` | Complete |
| **M5a** | Three-pane Omni Inbox (WhatsApp/IG/Messenger simulated), 24h service window, EN/KN templates, RERA footer guard, consent gating, saved replies | `b72bcda` | Complete |
| **M5b** | Live WhatsApp Cloud API adapter (`WHATSAPP_ALLOWLIST` + `is_demo_seed` guard), Meta webhooks, phoneless BSUID identity & phone request, brochure share | `a4c3f6a` | Complete |
| **M6** | JSON Automation Engine, `/api/cron/tick`, `FOR UPDATE SKIP LOCKED` delayed jobs, SLA breach alerts, dry-run tester, Notifications Bell | `59489ed` | Complete |
| **M7** | Site Visits calendar (Week/Month IST), advisory-locked slot capacity, outcomes + feedback, 24h/2h reminders, Events + auto LPs, ROI & mobile QR check-in | `8061447` | Complete |
| **M8** | **Dashboards & Reports** (`PROJECT_SPEC.md` §7.1 & §7.9) | — | **Remaining** |
| **M9** | **Security Centre & Settings** (`PROJECT_SPEC.md` §5, §7.11 & §7.12) | — | **Remaining** |
| **M10** | **Demo Control, Presenter Mode, Phase 2 Preview, Global Search (`Ctrl+K`), PWA & Release Polish** | — | **Remaining** |

---

## 2. Hard Constraints & ESLint Boundaries (Do Not Violate)

Before writing a line of code for M8–M10, verify you follow every invariant enforced in this repo:

1. **Zero Cost:** Open-source packages and free tiers only. Pinned exact versions in `package.json`. Ask the user before adding any new npm package.
2. **Synthetic Data & Live Messaging Safety:**
   - All seeded contacts carry `is_demo_seed = true`.
   - Real outbound WhatsApp messages are **blocked in backend code** for `is_demo_seed` leads and for any phone not explicitly in `WHATSAPP_ALLOWLIST`.
   - Never run real AI APIs in Phase 1 (only mocked sample cards on `/phase2-preview` in M10).
   - Never add calling/telephony automation, payment gateways, email sending, or portal integrations (Out of scope per `PROJECT_SPEC.md` §15).
3. **Strict Project Boundaries (ESLint fails if broken):**
   - `frontend/` must **never** import `pg`, `drizzle-orm`, `drizzle-kit`, `fastify`, `@fastify/*`, `pino`, `dotenv`, server-side `better-auth`, or any file from `backend/`.
   - `backend/` must **never** import `next`, `react`, `react-dom`, or any file from `frontend/`.
   - **No cross-project relative imports** (`../backend` or `../frontend`). All frontend-to-backend communication uses REST JSON + generated OpenAPI types (`npm run openapi:sync`).
   - **`process.env` reads are allowed ONLY in** `backend/src/config/` (and `drizzle.config.ts`) and `frontend/src/lib/env.ts` (and `next.config.ts`). Never read `process.env` directly inside modules or components.
   - `react/no-danger` is set to **error** in frontend ESLint (`dangerouslySetInnerHTML` is forbidden). Render all user/customer content as plain text.
4. **Server-Side RBAC & Serializer Masking:**
   - Never trust the frontend to hide fields or filter lists. All scoping (`agent` owns/assigned leads only) and contact masking (`maskPhone`, `maskEmail`) happen inside backend services/serializers before returning JSON.
   - Marketing role (`marketing`) never sees individual leads, bookings, inbox, site visits, or unmasked event attendees—only campaign/landing/event management and aggregated ROI with masked contacts where applicable.
   - Agent role (`agent`) gets `404` when requesting another agent's lead, visit, conversation, cost sheet, or booking by ID (prevents ID enumeration).
5. **Secrets Hygiene:**
   - Never print, log, or commit `.env`, `backend/.env`, or `frontend/.env`.
   - Check `git ls-files "*env*"` before every commit; only `.env.example`, `env.ts`, and `env.test.ts` may appear.
6. **File & Code Discipline:**
   - TypeScript strict mode (`no any`). Validate all inputs & OpenAPI responses with `zod` (`fastify-type-provider-zod`).
   - Next.js 16 conventions apply: authentication edge check uses `frontend/src/proxy.ts` (not `middleware.ts`), with full backend session verification inside Server Components (`fetchServerSession()`).
   - Keep modules clean, concise, and avoid modifying already-passing milestone modules unless required by the new milestone.

---

## 3. Architecture & Directory Structure

### Monorepo Layout
```text
RoyalCRM/
├─ package.json                   Root convenience scripts (typecheck:all, lint:all, test:all, build:all, openapi:sync, test:e2e)
├─ docker-compose.yml             Multi-container VPS stack (Postgres 18 + backend + frontend)
├─ PROJECT_SPEC.md                Authoritative functional & technical specification
├─ .agents/rules/project-rules.md Agent rules & non-negotiables
├─ docs/
│  ├─ architecture.md             Request flow, "where to put X" map, dependency rules
│  ├─ deployment.md               Netlify + Render + Neon guide & VPS Docker guide
│  ├─ public-endpoints.md         Public form capture, rate limits, tokens & privacy model
│  └─ HANDOVER.md                 This handover document
├─ .github/workflows/
│  ├─ ci.yml                      Separate CI jobs for backend, frontend, and Playwright e2e
│  └─ cron-tick.yml               Scheduled trigger for POST /api/cron/tick
├─ backend/                       Fastify 5 REST API (Port 4000)
│  ├─ src/
│  │  ├─ server.ts                Process entry, env bootstrap, graceful shutdown
│  │  ├─ app.ts                   Fastify builder, Swagger/OpenAPI (/api/openapi.json), middleware & route registration
│  │  ├─ config/                  env.ts (Zod schema, fail-fast secrets), constants.ts
│  │  ├─ auth/                    Better Auth Fastify integration & helper
│  │  ├─ middleware/              session.ts, authz.ts, security.ts (Helmet/CORS/Origin), rate-limit.ts, audit.ts, error-handler.ts, request-id.ts
│  │  ├─ modules/                 Domain modules (routes, controller, service, schemas, serializers, helpers)
│  │  ├─ integrations/            Adapters: whatsapp/, meta-leads/, linkedin/, capi/, inbox/, shared/
│  │  ├─ automation/              Pure condition evaluator, assignment engine, action executor, types
│  │  ├─ jobs/                    tick.ts (runSchedulerTick coordinator)
│  │  └─ db/
│  │     ├─ client.ts             pg Pool + Drizzle ORM client
│  │     ├─ schema/               auth.ts, automation.ts, bookings.ts, crm.ts, enums.ts, governance.ts, inbox.ts, inventory.ts, marketing.ts, index.ts
│  │     └─ seed/                 Deterministic seeded RNG modules (users, projects, campaigns, leads, inbox, events-visits, governance, reset)
│  ├─ assets/fonts/               OFL Noto Sans fonts + SHA-256 checksum README for PDFKit INR glyph rendering
│  ├─ drizzle/                    SQL migrations 0000 through 0011 + meta snapshots
│  ├─ scripts/                    migrate.ts, seed.ts, seed-reset.ts, create-user.ts, export-openapi.ts
│  └─ tests/                      29 Vitest unit + Fastify injection integration suites (124 tests)
├─ frontend/                      Next.js 16 App Router UI (Port 3000)
│  ├─ src/
│  │  ├─ proxy.ts                 Next.js 16 cookie presence guard for CRM routes (/lp, /checkin, /privacy, /terms, /login public)
│  │  ├─ app/
│  │  │  ├─ (auth)/login/         Login + DEMO_MODE quick role switcher
│  │  │  ├─ (crm)/                Authenticated App Shell routes (layout.tsx verifies session via backend)
│  │  │  ├─ lp/[slug]/            SSR public landing page + thank-you route (Noto Sans Kannada font, zero CRM chrome)
│  │  │  ├─ checkin/[eventId]/    SSR public mobile QR check-in kiosk (zero CRM chrome)
│  │  │  ├─ privacy/ & terms/     Public template legal notice pages
│  │  ├─ features/<domain>/       Domain React Query hooks, dialogs, views, unit tests
│  │  ├─ components/
│  │  │  ├─ ui/                   shadcn/ui + Radix primitives
│  │  │  ├─ layout/               app-shell.tsx, app-sidebar.tsx, app-topbar.tsx, access-restricted.tsx, guarded-placeholder.tsx
│  │  ├─ lib/                     api-client.ts, api-types.ts (generated), env.ts, permissions.ts, server-api.ts, format.ts, units.ts
└─ e2e/
   ├─ playwright.config.ts        Starts backend + frontend and runs Chromium tests
   └─ tests/                      12 E2E specs (m0-foundation.spec.ts through m7-visits-events.spec.ts, 21 tests)
```

### Request Flow & First-Party Auth Architecture
1. Browser interacts exclusively with the Next.js origin (`http://localhost:3000` locally, Netlify in production).
2. Next.js `next.config.ts` rewrites `/api/:path*` to `${BACKEND_URL}/api/:path*` and forwards `Cookie` / `X-Forwarded-For` headers so Better Auth session cookies remain first-party.
3. Server Components call `fetchServerSession()` / `fetchDashboardOverview()` in `frontend/src/lib/server-api.ts`, forwarding cookies to Fastify and handling role/redirect guards server-side.
4. External webhooks (`/api/webhooks/whatsapp`, `/api/webhooks/meta-leads`, `/api/webhooks/linkedin-leads`) and liveness/readiness probes (`/api/health`, `/api/ready`) hit the Fastify backend directly (`BACKEND_PUBLIC_URL`), preserving exact raw request bytes for HMAC-SHA256 verification.

---

## 4. Database, Migrations, Seed & Security Triggers

### Database Engine & Portability
- **PostgreSQL 18** locally (and portable to Neon free tier / VPS Docker). Requires extension `pg_trgm` for fuzzy lead name + locality matching.
- No Neon-specific SQL features are used.

### Applied Drizzle Migrations (`backend/drizzle/`)
All migrations from `0000` through `0011` are already applied to the database:
- `0000_optimal_shotgun.sql` – Core schema (`organizations`, Better Auth tables, `contacts`, `leads`, `projects`, `plots`, `campaigns`, `inbox`, `visits`, `events`, `audit_logs`, etc.) + `pg_trgm` indexes.
- `0001_audit_logs_append_only.sql` – PostgreSQL `BEFORE UPDATE OR DELETE` trigger blocking mutation/deletion of `audit_logs`.
- `0002_chemical_mindworm.sql` – Auth / role refinements.
- `0003_dizzy_star_brand.sql` – `import` lead source enum + `booking_details_pending`.
- `0004_cynical_silver_fox.sql` – Consent status enum (`granted`, `revoked`, `legacy_unverified`) + backfill.
- `0005_slim_wallow.sql` – Inventory partial unique active-hold constraint & asset-type check constraint (`plot_id` XOR `parcel_id`).
- `0006_consent_import_backfill.sql` – Corrective backfill ensuring CSV-imported leads remain `legacy_unverified`.
- `0007_m3b_bookings_payments_documents.sql` – `bookings`, `booking_installments`, append-only trigger on `payments` + unique `reverses_payment_id` index, `documents`, atomic booking/document number sequences.
- `0008_consent_purpose.sql` – `consent_purpose` enum (`enquiry_contact`, `marketing_updates`), backfill, default removal so callers must specify purpose explicitly.
- `0009_m4a_campaigns_landing_pages.sql` – `ad_spend_daily` converted to bigint `spend_paise`, `landing_pages` draft/published JSON columns, `public_submission_rate_limits`.
- `0010_m4b_webhooks_integrations_capi.sql` – `integration_events`, `simulated_meta_leads`, `capi_events` unique `(lead_id, event_name)` index.
- `0011_m5a_inbox_core.sql` – `conversations` window/channel refinements, `messages` idempotency (`client_message_id` & `provider_message_id`), `conversation_reads` per-user tracking, `saved_replies`.

### Schema Inventory (`backend/src/db/schema/`)
- **`auth.ts`:** `organizations`, `users`, `sessions`, `accounts`, `verifications`, `teams`, `teamMembers`
- **`crm.ts`:** `contacts`, `contactIdentities`, `leads`, `leadEvents`, `tasks`, `siteVisits`, `visitFeedback`, `eventRegistrations`
- **`inventory.ts`:** `projects`, `plots`, `parcels`, `inventoryHolds`
- **`bookings.ts`:** `bookings`, `bookingInstallments`, `payments`, `documents`, `orgSequences`
- **`marketing.ts`:** `campaigns`, `creatives`, `adSpendDaily`, `landingPages`, `publicSubmissionRateLimits`, `events`
- **`inbox.ts`:** `conversations`, `messages`, `messageTemplates`, `conversationReads`, `savedReplies`
- **`automation.ts`:** `automationRules`, `automationRuns`, `scheduledJobs`
- **`governance.ts`:** `notifications`, `auditLogs`, `consentRecords`, `capiEvents`, `settings`, `integrationStatus`, `savedViews`, `integrationEvents`, `simulatedMetaLeads`

### Seed Data & Reset Safety
- `npm --prefix backend run db:seed` requires `DEMO_MODE=true` and `DEMO_PASSWORD` (>= 8 chars). It uses deterministic seeded PRNG (`SEED_ANCHOR_DATE`, defaulting to runtime date) and is idempotent on repeat runs.
- Deterministic baseline counts verified after every seed:
  - **9** users (1 Owner, 1 Manager, 1 Marketing, 6 Agents), **4** projects (`Royal Greens` 142 plots, `Royal Heritage Layout` 220 plots, `Royal Meadows` 96 plots, `Royal Farms` 24 parcels = **458** plots & **24** parcels, **11** active holds), **480** leads, **19** bookings (**55** installments, **30** payments), **8** campaigns (**11** creatives, **450** ad-spend rows), **5** landing pages (4 published + 1 draft), **40** conversations (**156** messages, **8** EN/KN templates, **6** saved replies), **8** events, **70** site visits, **10** integration events, **35** CAPI events, **8** automation rules, **20** automation runs.
- Because `audit_logs`, `payments`, and `booking_installments` have append-only/immutability protections, resetting the demo DB uses the CLI-only **`npx tsx scripts/seed-reset.ts --confirm=royalcrm`** (never exposed via HTTP routes), which checks `DEMO_MODE=true` and matching database name, truncates demo tables in a controlled reset, and re-runs `runDemoSeed()`.

---

## 5. Detailed Inventory of Completed Work (M0 – M7)

### Role Matrix (`backend/src/middleware/authz.ts` & `frontend/src/lib/permissions.ts`)

| Capability | `owner_admin` | `manager` | `agent` | `marketing` |
|---|---|---|---|---|
| Leads / Pipeline | All | All (no CSV export) | Own / assigned (`404` otherwise, masked phone/email, 25/day reveal) | Blocked (`403`) |
| Bookings / Payments | Full (Owner-only cancel, payment reversal, >cap discount) | Create & record payments up to discount cap | Read-only own leads (`404` otherwise), cost sheet own leads | Blocked (`403`) |
| Inventory / Holds | Full + RERA & plot price edits | Full hold / release / extend | Read & max 3 active holds for own leads (masks other agents' holds) | Read-only project summary counts & starting prices |
| Inbox (WhatsApp/IG/MSG) | Full + simulate reply + templates | Full + templates | Own leads only (`404` otherwise, cannot assign, masked) | Blocked (`403`) |
| Site Visits | Full | Full | Own leads only (`404` otherwise, masked) | Blocked (`403`) |
| Campaigns & Landing Pages | Full | Full | Blocked (`403`) | Full (aggregates only on performance, masked where PII applies) |
| Events & Check-In Roster | Full | Full | Blocked (`403`) | Full + masked attendee phones |
| Integrations & Webhooks | Full + Test simulators & reveal token | Events & replay (no Demo simulators) | Blocked (`403`) | Status & 7-day counts only (`403` on payloads/replay) |
| Automations & Scheduler | Full + manual tick | Full + manual tick | Blocked (`403`) | Blocked (`403`) |

### Implemented Backend API Surface (`backend/src/modules/*`)
1. **`health`** (`GET /api/health`, `/api/ready`, `/api/config`): DB connectivity check & public config flags (`demoMode`, `appName`).
2. **`auth`** (Better Auth `/api/auth/*` + `POST /api/demo/role-switch` in `DEMO_MODE` + `/api/session`): Public sign-up disabled; login routes rate-limited; demo role switch bypasses login rate limits cleanly.
3. **`dashboard`** (`GET /api/dashboard/overview`): Role-scoped summary metrics & portfolio cards (baseline used by `/dashboard`, ready for M8 expansion).
4. **`leads`** (`/api/leads/*`): Search, 9+ filters, pagination, sorting, saved views, `pg_trgm` fuzzy duplicates + field-by-field merge, pure rule-based scorer (`score.ts`), phone E.164 normalization (`+91` default), tasks CRUD, notes, timeline, 25/day rate-limited `reveal` audit endpoint, `/api/leads/since` live polling, Excel-safe CSV import preview/confirm, CSV-injection-escaped CSV export (`= + - @` prefixed with `'`, 5,000-row cap, consent `legacy_unverified` guard on imports).
5. **`pipeline`** (`/api/pipeline/*`): Kanban columns (50 cards/column cap + load more), stage transitions refusing `"booked"` unless triggered by booking transaction, requiring Lost reason, role-scoped.
6. **`inventory`** (`/api/inventory/*`): Projects list/detail, plots & farm parcels filters, `units.ts` conversions (`1 acre = 43560`, `1 gunta = 1089`, `1 cent = 435.6`, `1 sq yd = 9`, `1 sq m = 10.7639`), Owner RERA & price edits (with RERA guard), advisory-locked 48h/max-7d holds (`pg_advisory_xact_lock` 3-hold limit per agent, `SELECT ... FOR UPDATE`, partial unique active index, concurrent `releaseExpiredHolds()`).
7. **`bookings` & `documents`** (`/api/bookings/*`, `/api/documents/*`): Atomic transactional booking creation (`Idempotency-Key` with user binding & `409` body mismatch check, hold -> converted, basis-points discount cap, RERA guard), immutable milestone schedules + editable templates, append-only payment ledger (`upi`, `neft_rtgs`, `cheque`, `card`, `other`—no cash) with Owner full reversal & IST overdue calculation, server-side **PDFKit** PDFs with embedded Noto Sans OFL fonts (INR `₹` glyph support + `DEMO_MODE` diagonal watermark, `Cache-Control: no-store`, zero PII in filenames) for Cost Sheet, Booking Acknowledgement (with `amount-words.ts` Indian numbering), and Sample Project Packs.
8. **`campaigns` & `landing-pages` & `public-capture`** (`/api/campaigns/*`, `/api/landing-pages/*`, `/api/public/*`): Campaign CRUD, pure UTM builder, SQL ROI performance aggregates (`null` on zero denominator), `ad_spend_daily` paise CSV import + mock sync; strict-zod JSON landing page content (no HTML, HTTPS/tel/wa.me links only, generated image keys only, 64 KB limit), draft/published snapshot, EN/KN bilingual content; hardened `/api/public/landing-pages/:slug` (signed HMAC form token with `PUBLIC_FORM_SECRET` + 2s min delay + honeypot + per-IP & DB-backed HMAC-phone rate limits + stripped control chars + dual consent purposes `enquiry_contact` & `marketing_updates` storing notice hash/version).
9. **`integrations` & `webhooks`** (`/api/integrations/*`, `/api/webhooks/*`): Route-scoped raw-byte body parsing (`256 KB` limit), constant-time `X-Hub-Signature-256` verification (`META_APP_SECRET`) and LinkedIn simulated signature (`LINKEDIN_SIMULATED_SECRET`), `integration_events` deduplication + masked PII viewer + idempotent replay + retention purge; simulated Meta Lead Ads (`15-17` digit `meta_lead_id`), WhatsApp Cloud API webhook verification & inbound BSUID/phone parsing + `is_demo_seed`/`WHATSAPP_ALLOWLIST` outbound enforcement, Meta CAPI simulated stage events hashed per Meta rules in `backend/src/integrations/capi/`.
10. **`inbox`** (`/api/inbox/*`): Three-pane cursor-paginated conversations & messages, per-user unread counts (`conversation_reads`), 24h customer service window check, `{{variable}}` EN/KN templates, automatic RERA footer enforcement + consent purpose check (`marketing_updates` vs `enquiry_contact`), `clientMessageId` send idempotency, internal staff notes, saved replies, brochure WhatsApp dispatch, Owner `"Simulate customer reply"`, quick stage change & quick task creation.
11. **`automations`, `notifications`, & `cron`** (`/api/automations/*`, `/api/notifications/*`, `/api/cron/tick`): Pure condition & action interpreter (`backend/src/automation/`), `runSchedulerTick()` (`backend/src/jobs/tick.ts`) handling expired holds, `FOR UPDATE SKIP LOCKED` delayed `wait` jobs, untouched-lead SLA alerts, Day 1/3/7 follow-up cadences, overdue task alerts, webhook retention purge, and M7 visit reminders; constant-time `CRON_SECRET` cron route + `DEMO_MODE` throttled client polling; rule builder, dry-run tracer, and polling Notifications Bell.
12. **`visits` & `events`** (`/api/visits/*`, `/api/events/*`, `/api/public/checkin/*`): IST slot capacity locking (`409` on overflow), pickup/group trip/vehicle logistics, outcome transitions + `no_show` task creation + CAPI `SiteVisitCompleted`, post-visit feedback, idempotent 24h/2h reminders (`dispatchVisitRemindersTx`); Event creation auto-building linked RSVP landing pages, pure integer INR `computeEventRoi()`, QR standee & attendee ticket links, privacy-safe public `/checkin/[eventId]` lookup & confirmation.

---

## 6. What Is Remaining (Detailed Blueprints for M8, M9, M10)

> **Rule for Copilot Coding Agent:** Work **one milestone at a time** (M8 -> M9 -> M10). Before coding each milestone: produce/present a plan if working interactively, update `openapi:sync` after backend changes, maintain all boundary rules, add Vitest + Playwright tests, verify in browser as every role with screenshots, update `walkthrough.md`, verify `git ls-files "*env*"` is clean, and commit per milestone.

### Remaining Milestone M8: Dashboards & Reports (`PROJECT_SPEC.md` §7.1 & §7.9)

#### Current State Starting M8
- `backend/src/modules/dashboard/` currently only provides a lightweight `GET /api/dashboard/overview` used by the existing [`frontend/src/app/(crm)/dashboard/page.tsx`](../frontend/src/app/%28crm%29/dashboard/page.tsx) (basic KPI cards and portfolio status).
- [`frontend/src/app/(crm)/reports/page.tsx`](../frontend/src/app/%28crm%29/reports/page.tsx) is still a `<GuardedPlaceholder />`.
- Packages **not yet installed** (check `PROJECT_SPEC.md` §3 & ask/pin cleanly before adding): Recharts (if using Recharts for shadcn charts) and Apache ECharts (`echarts` / wrapper) — note `PROJECT_SPEC.md` §3 specifies *"Recharts via shadcn charts, Apache ECharts only for the funnel and the heatmap"*.

#### Required Backend Work (`dashboard` expansion + new `reports` module)
1. **Upgraded Dashboard Analytics (`GET /api/dashboard/analytics` or expanded `/api/dashboard/overview`):**
   - Date-range query params (`from`, `to`, `compare` toggle for period-over-period % deltas).
   - **KPI cards with period deltas:** Total leads, contacted %, average first-response time (minutes from creation to first outbound touch/contacted event), visits scheduled, visits completed, bookings, cost per lead, cost per site visit.
   - **Chart datasets (SQL-aggregated, role-scoped):**
     - Leads over time (stacked series by source, daily buckets).
     - Sales funnel stages (counts + conversion % step-to-step).
     - Source split breakdown.
     - First-response-time histogram buckets (`<15m`, `15-60m`, `1-4h`, `4-24h`, `>24h`).
     - Top campaigns table (with daily trend sparkline array, spend, leads, visits, cost per visit).
     - Locality demand bar dataset.
     - Agent leaderboard (assigned leads, contacted %, visits attended, bookings, avg response time; scoped appropriately).
   - **Live alerts & activity feed endpoint** (`GET /api/dashboard/alerts` or bundled with `refresh`): untouched leads past SLA, overdue tasks, today's site visits (IST), inventory holds expiring within 24 h, recent timeline activity (role-scoped + masked for Agents).
2. **Reports Module (`backend/src/modules/reports/`):**
   - Presets per `PROJECT_SPEC.md` §7.9:
     1. **Marketing ROI** (by campaign, creative, locality, and event: spend, impressions, clicks, leads, cost/lead, qualified leads, cost/qualified, visits, cost/visit, bookings, cost/booking — zero denominators return `null`).
     2. **Funnel Conversion** (stage counts, conversion rates, drop-off).
     3. **Agent Performance** (per-advisor metrics; blocked or own-only for `agent`, hidden or redacted for `marketing`).
     4. **Response Times** (bucketed distribution + trend).
     5. **Lost Reasons** (breakdown by reason code & project).
     6. **Source Quality Heatmap** (2D matrix: campaign/source x pipeline stage).
     7. **Plot Sales Velocity** (per project available/hold/booked/sold & recent bookings pace).
     8. **Demand by Locality vs Inventory** (lead locality demand counts alongside available plot/parcel supply).
   - **Saved Report Views:** Reuse `saved_views` (`entityType = "report"`) scoped per user/org for saving preset + filter configurations.
   - **Permissioned Report CSV Export (`POST /api/reports/export`):**
     - Strictly enforces RBAC: **Owner/Admin** full; **Manager** allowed on aggregates/approved reports per Section 5 or explicit admin-approved toggle; **Marketing** allowed ONLY on Marketing ROI / campaign aggregates (zero individual PII, masked contacts where any summary exists, `403` on Agent Performance & PII reports); **Agent** allowed only own summary metrics or blocked from bulk exports (`403` on org CSV exports).
     - Uses existing CSV-injection sanitizer (`'=` prefix rule), rate limits, row cap, and writes `audit_logs`.

#### Required Frontend Work
1. **`/dashboard` (`frontend/src/features/dashboard/`):**
   - Date range selector + "Compare to previous period" toggle + `"Sample data"` badge shown whenever `demoMode === true`.
   - Responsive KPI strip with tabular numerals (`en-IN` lakh/crore formatting) and delta chips.
   - Charts: Recharts stacked area (leads over time), donut (source split), bar (locality demand), histogram (response times), top campaigns table with sparkline, agent leaderboard, **Apache ECharts** sales funnel + **Apache ECharts** source quality heatmap, plus auto-refreshing (polling) Live Activity Feed & SLA/Visit/Hold Alerts Panel.
   - Loading skeletons, empty states, and error states on every card/chart.
2. **`/reports` (`frontend/src/features/reports/`):**
   - Preset switcher for all 8 reports, filters (date range, project, campaign, source, owner), period comparison, Save Report view dialog, and Export CSV button (hidden/disabled honestly or role-guarded per Section 5).
   - Role scoping check: Marketing lands on Marketing ROI / Funnel / Source Quality / Locality presets and cannot view Agent leaderboard or unmasked buyer details; Agent sees Own Performance only.

---

### Remaining Milestone M9: Security Centre & Settings (`PROJECT_SPEC.md` §5, §7.11, §7.12)

#### Current State Starting M9
- `audit_logs` has its append-only trigger (`0001_audit_logs_append_only.sql`) and `GET /api/audit-logs` (`backend/src/modules/audit/`) is already live.
- `consent_records` with `purpose` (`enquiry_contact` | `marketing_updates`), `status` (`granted` | `revoked` | `legacy_unverified`), `notice_version`, `notice_hash`, `ip_hmac`, and `user_agent` is already live.
- `settings` JSONB key-value table already stores SLA/working hours, RERA/booking templates, WhatsApp public number, and consent notice settings across existing modules.
- [`frontend/src/app/(crm)/security/page.tsx`](../frontend/src/app/%28crm%29/security/page.tsx) and [`frontend/src/app/(crm)/settings/page.tsx`](../frontend/src/app/%28crm%29/settings/page.tsx) are still `<GuardedPlaceholder />`.

#### Required Backend Work (`security` & `settings` modules)
1. **Security & Privacy Centre APIs (`backend/src/modules/security/` or extending `audit/`):**
   - **Permissions & Policy Matrix (`GET /api/security/overview`):** Returns authoritative server role matrix from `authz.ts` + org security policies stored in `settings` (`maskingEnabledForAgents`, `dailyRevealLimit`, `requireExportReason`, `managerExportApprovalRequired`, `retentionDays`), plus **"Demo" backup status card** (last seed/migration timestamp, marked clearly `"Demo"`).
   - **Active Sessions & Instant Revoke (`GET /api/security/sessions`, `POST /api/security/sessions/:sessionId/revoke`, `POST /api/security/users/:userId/revoke-all`):** Lists Better Auth `sessions` joined with `users`, allows Owner/Admin to revoke an active session or all sessions of a user immediately (invalidates Better Auth session row + writes `session_revoked` audit entry).
   - **"Agent Resigns" Workflow (`POST /api/security/offboard-agent`):** Atomically revokes all sessions of the target agent, deactivates or flags user if requested, bulk-reassigns their active leads/conversations/open tasks to chosen replacement advisor(s), and writes auditable `lead_assigned` + `session_revoked` entries.
   - **Per-Lead "Who Accessed This" Panel (`GET /api/leads/:id/access-log` or filter on `/api/audit-logs?targetType=lead&targetId=...`):** Shows every `lead_viewed`, `contact_revealed`, `lead_exported`, `lead_stage_changed`, `lead_assigned`, and `booking_created` audit record for a lead (Owner & Manager; `403` for Agent/Marketing).
   - **Consent Ledger Viewer & Update (`GET /api/security/consent-ledger`, `PATCH /api/security/consent-ledger/:id`):** Filterable table by purpose, status, channel, and source with notice version/hash evidence.
   - **Data Deletion / Anonymisation Workflow (`POST /api/security/leads/:id/anonymise`):** Owner/Admin only with required reason. Anonymises `contacts` (`fullName -> "Anonymised Buyer"`, clears `primaryPhoneE164`/`email`, clears `contactIdentities` identifiers, marks lead status `anonymised`/`deleted_pii` or revokes consent), leaves immutable financial/booking/audit referential keys intact without personal data, revokes active holds if any, and writes an append-only `deletion_requested` audit entry. Verify all existing queries handle anonymised contacts cleanly without crashing.
   - **Security RBAC (`PROJECT_SPEC.md` §5):** `owner_admin` has full access; `manager` has limited read access (audit logs, consent ledger, session visibility; no destructive policy toggles, anonymisation, or session revocations unless explicitly allowed); `agent` and `marketing` receive `403`.
2. **Settings APIs (`backend/src/modules/settings/`):**
   - Consolidated settings endpoints (`GET /api/settings`, `PATCH /api/settings/:section`) unifying: Team & Roles roster (with Owner-only role updates + active toggle, audited `role_changed` and `user_deactivated`), Pipeline stage display config & Lead sources metadata, Message Templates EN/KN CRUD (linking cleanly with existing `inbox` templates), Assignment rules & SLA/working hours (linking cleanly with `automations`), Org Branding (name, RERA default declaration, public WhatsApp number, consent notice copy/version), and User/Org Area Unit Preference (`sqft`, `sqyd`, `sqm`, `gunta`, `cent`, `acre`) reflected across Inventory & Cost Sheets.

#### Required Frontend Work
1. **`/security` (`frontend/src/features/security/`):**
   - Tabbed Security & Privacy Centre (Owner full; Manager limited; Agent & Marketing see `<AccessRestricted />`):
     - **Overview & Controls:** Policy toggles (`masking`, `reveal quota`, `export reason`), Demo Backup Status card (`"Demo"` badge), and **"Your Data, Your Control"** architecture commitment card (private India hosting option, daily encrypted backups, 72-hour breach notification design — explicitly phrased as production design commitments, not certifications).
     - **Audit Log Viewer:** Filterable by actor, action, date range, target entity, plus audited CSV export (Owner).
     - **Active Sessions & Offboarding:** Live sessions list with per-session Revoke + guided **"Agent Resigns"** offboard modal (select agent -> target advisor(s) -> revoke sessions & reassign -> jump to audit log).
     - **Consent Ledger & Anonymisation:** Filterable consent evidence ledger (`enquiry_contact` vs `marketing_updates`, notice hash/version) and Search/Select Lead -> Confirm Anonymise modal.
     - **Role & Permission Matrix:** Read-only visual matrix generated from backend policy.
   - **Lead Detail Integration:** Add a **"Who Accessed This"** section or sub-panel in Lead Detail (visible to Owner & Manager only) backed by lead audit logs.
2. **`/settings` (`frontend/src/features/settings/`):**
   - Tabbed settings workspace (Team & Roles, Message Templates EN/KN, Assignment & SLA Working Hours, Inventory & Booking Policies + Area Unit Preference, Public Capture & Branding). Owner full edit; Manager limited view/operational edits; Agent/Marketing `<AccessRestricted />`.

---

### Remaining Milestone M10: Demo Control, Polish & Ship (`PROJECT_SPEC.md` §4, §7.14, §7.15, §11, §12, §13)

#### Current State Starting M10
- [`frontend/src/app/(crm)/demo-control/page.tsx`](../frontend/src/app/%28crm%29/demo-control/page.tsx) currently mounts `DemoSchedulerPanel` (tick trigger) and `DemoSimulateReplyPanel` (simulated customer reply) plus a `<GuardedPlaceholder />`.
- [`frontend/src/app/(crm)/phase2-preview/page.tsx`](../frontend/src/app/%28crm%29/phase2-preview/page.tsx) is a `<GuardedPlaceholder />`.
- [`frontend/src/components/layout/app-topbar.tsx`](../frontend/src/components/layout/app-topbar.tsx) has a Search CRM button (`⌘K`) that shows an M10 placeholder toast.
- `cmdk` (`1.1.1`) is already installed in `frontend/package.json`!

#### Required Work in M10
1. **Complete Demo Control Panel (`/demo-control`, `DEMO_MODE=true` & `owner_admin` only):**
   - Keep `DemoSchedulerPanel` and `DemoSimulateReplyPanel`, and add:
     - **Full Event & Lead Simulators:** Simulate Meta Lead Ad (pick campaign), LinkedIn Lead, Landing Page Submission (calling public capture with valid token), Click-to-WhatsApp enquiry (with referral payload), Instagram DM, and Batch of N simulated leads (all flagged `is_demo_seed = true`).
     - **Time Controls:** Adjustable `DEMO_TIME_SCALE` multiplier control (stored cleanly in backend runtime/org settings for `DEMO_MODE` alongside "Run tick now").
     - **"Agent Resigns" Scenario Launcher:** One-click/guided shortcut reusing M9 offboarding workflow and linking straight to resulting audit log entries.
     - **Quick Role Switcher & Confirmation-Gated Database Reset:** Explicit note/dialog explaining CLI reset safety (`npx tsx scripts/seed-reset.ts --confirm=<db>`) or carefully guarded `DEMO_MODE`-only reset flow matching security requirements (verify whether user wants HTTP reset strictly forbidden or confirmation-token protected—note M3b decision #8 stated *"never exposed to the app's normal routes"*, so check `PROJECT_SPEC.md` §11 vs M3b preference and ask/align cleanly before building an HTTP truncate route!).
   - **Presenter Mode Overlay / Drawer (`frontend/src/components/layout/`):**
     - Available globally in `DEMO_MODE=true` for Owner/Admin as a collapsible side checklist with the **6-step pitch script**, deep-linking to each step's page:
       1. Public Landing Page submit (`/lp/...`)
       2. Lead appears live + welcome automation fires (`/leads`)
       3. Two-way Inbox chat (`/inbox`)
       4. Agent masked view + contact reveal + revoke/reassign (`/leads` & `/security`)
       5. Marketing ROI & Funnel Dashboard (`/dashboard` / `/reports`)
       6. Security & Privacy Centre (`/security`)
2. **Phase 2 Preview (`/phase2-preview`):**
   - Clearly labelled banner: **`"Coming in Phase 2 — Preview, shown with sample output only. Zero AI calls are executed in Phase 1."`**
   - Five static mocked demo cards (`PROJECT_SPEC.md` §7.15):
     1. AI Lead Conversation Summary
     2. Suggested WhatsApp Reply in Kannada (marked `"needs native-speaker review"`)
     3. Predictive Lead Score Breakdown with AI reason weights
     4. Weekly `"Why We Lose Deals"` Insight
     5. Dormant-Lead Revival Prioritised List
3. **Global Search & Command Palette (`Ctrl+K` / `Cmd+K`, §7.14):**
   - Backend endpoint `GET /api/search?q=...` scoped by caller role (returns matching leads with contact masking for Agents and zero PII for Marketing, plus matching contacts, projects, plots, and conversations).
   - Frontend `cmdk` Command Palette wired to Topbar search button & `Cmd/Ctrl+K` hotkey: jump to routes, search CRM records live, and Owner quick actions (new lead, new task, simulate lead, open keyboard shortcuts help).
   - Add a **Keyboard Shortcuts Help Dialog** (`?`) documenting both Inbox and Lead List / Global shortcuts.
4. **PWA, Performance & Accessibility Pass:**
   - Web App Manifest (`frontend/public/manifest.webmanifest` or Next.js `app/manifest.ts`), SVG/PNG app icons, minimal offline shell service worker (no caching of authenticated `/api/*` JSON/PII!).
   - Verify keyboard accessibility (focus rings, ARIA labels, Escape closes dialogs, zero `div` click handlers without semantics), < 2 s load times on seeded data, zero console errors across all routes, and Mobile Lighthouse pass on `/lp/[slug]`.
5. **Final Documentation & Full End-to-End Ship Verification (`PROJECT_SPEC.md` §13):**
   - Author [`docs/demo-script.md`](./demo-script.md) matching the 6-step Presenter Mode walkthrough.
   - Review/update root [`README.md`](../README.md), [`docs/deployment.md`](./deployment.md), [`docs/architecture.md`](./architecture.md), and [`backend/.env.example`](../backend/.env.example) / [`frontend/.env.example`](../frontend/.env.example) so switching WhatsApp to `live` mode, deploying to Netlify+Render+Neon, or running Docker Compose is completely documented.
   - Ensure full Playwright E2E coverage across M0–M10 (`npm run test:e2e`), run `npm run typecheck:all`, `npm run lint:all`, `npm run test:all`, `npm run build:all`, confirm `git ls-files "*env*"` contains zero secrets, and commit as M10.

---

## 7. Quick-Start Operational Playbook for Copilot Agent

### Environment Setup Rules
- Config templates live in [`backend/.env.example`](../backend/.env.example) and [`frontend/.env.example`](../frontend/.env.example).
- Local developer `.env` files already exist at `backend/.env` and `frontend/.env` (both gitignored). **Do not read, print, echo, or commit their values.**
- Required backend env variables with no built-in fallback defaults when active:
  - `DATABASE_URL`, `BETTER_AUTH_SECRET`, `PUBLIC_FORM_SECRET`
  - `META_APP_SECRET`, `META_LEADS_VERIFY_TOKEN`, `LINKEDIN_SIMULATED_SECRET` (required when `WEBHOOKS_ENABLED="true"`)
  - `CRON_SECRET` (optional globally, required by `/api/cron/tick`; tests stub it via `vi.stubEnv`)
- Important runtime flags: `DEMO_MODE`, `DEMO_PASSWORD`, `DEMO_TIME_SCALE`, `WHATSAPP_MODE`, `WHATSAPP_ALLOWLIST`, `META_GRAPH_VERSION` (`v27.0`), `META_CAPI_MODE` (`simulated`), `TRUSTED_PROXY_HOPS`.

### Essential Commands (Run from Repo Root on Windows PowerShell or Linux Shell)

```powershell
# 1. Database migrate & deterministic demo seed / reset
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
npx --prefix backend tsx scripts/seed-reset.ts --confirm=royalcrm

# 2. After ANY backend route/schema change, sync OpenAPI JSON & TS types!
npm run openapi:sync

# 3. Full Quality Gates (MUST PASS before finishing any milestone)
npm run typecheck:all
npm run lint:all
npm run test:all        # NOTE: run via npm scripts, NOT bare `npx vitest` from root!
npm run build:all

# 4. Playwright E2E Suite (clear Next dev cache if UI routes changed)
if (Test-Path frontend\.next\dev) { Remove-Item -Recurse -Force frontend\.next\dev }
npm run test:e2e

# 5. Pre-Commit Secret Hygiene Check
git ls-files "*env*"
```

### Verified Baseline Metrics at Handover (`8061447`)
Every gate below passed immediately prior to writing this handover document:
- **`npm run typecheck:all`:** 0 errors (`backend` + `frontend`)
- **`npm run lint:all`:** 0 errors (`backend` + `frontend` including ESLint boundary rules and `react/no-danger`)
- **`npm run test:all`:** Backend `29` test files / `124` tests passed; Frontend `3` test files / `9` tests passed
- **`npm run build:all`:** Backend `tsc -p tsconfig.build.json` and Frontend `next build` (Next.js 16.5.1 Turbopack) succeeded cleanly
- **`npm run test:e2e`:** All `12` spec files / `21` Playwright Chromium tests passed cleanly across M0–M7 in ~2.3 min
- **Tracked Env Files (`git ls-files "*env*"`):** Only `backend/.env.example`, `backend/src/config/env.ts`, `backend/tests/env.test.ts`, `frontend/.env.example`, `frontend/src/lib/env.ts`

### Common Pitfalls & Gotchas Learned During M0–M7
1. **Vitest Invocation:** Never run `npx vitest` from workspace root; backend tests require `backend/vitest.config.ts` to inject `backend/.env` and clean pool settings. Always use `npm --prefix backend test` or `npm run test:all`.
2. **Next.js 16 Turbopack Dev Cache:** After modifying/adding frontend routes or renaming pages, remove `frontend/.next/dev` before starting `npm run test:e2e` so stale route manifests are cleared.
3. **Seed Reset Before & After Integration/E2E Suites:** Because integration tests and Playwright tests mutate leads, visits, holds, and events, keep `resetAndReseedDemoData({ confirmDatabase })` in `beforeAll`/`afterAll` hooks (just like `backend/tests/visits-events.test.ts` and `e2e/tests/m7-visits-events.spec.ts`) so tests stay 100% deterministic.
4. **Demo Role Login Redirects & Button Names:** On `/login`, Demo Role Switcher buttons match `/Owner \/ Admin/i`, `/Manager/i`, `/Agent/i`, and `/Marketing/i`, and all roles redirect to `/dashboard` after sign-in.
5. **Append-Only Tables:** Never issue SQL `UPDATE` or `DELETE` against `audit_logs` or `payments` in tests or services—DB triggers intentionally reject them. Use `db:seed:reset` for test resets and full reversal entries for payment corrections.
6. **Agent Lead Scoping (`404` vs `403`):** Always return `404` (never `403`) when an Agent requests a specific resource ID (`leadId`, `visitId`, `conversationId`, `bookingId`) they do not own, so resource existence is never leaked. Return `403` when a whole capability/module is forbidden to a role (e.g., Marketing accessing `/api/leads` or `/api/visits`, Agent accessing `/api/events` or `/api/campaigns`).
