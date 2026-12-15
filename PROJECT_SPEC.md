# Royal Infra Realty Lead CRM: Phase 1 Demo. Build Specification

> For the coding agent. Read this whole file, plus `.agents/rules/project-rules.md`, before writing any code.
> Work in Planning mode. Build in milestones (section 14). After each milestone: run the quality gates, verify in the browser, produce a walkthrough with screenshots, commit, then STOP and wait for the user to say "continue".

---

## 1. Goal and context

Build a fully working, impressive demo of a custom lead-generation CRM for **Royal Infra Realty**, a Bengaluru-based developer selling residential plots, gated plotted communities and farmhouse land (Bengaluru, Mysuru, Gadag, Gundlupet). A marketing agency will pitch this to the client's owners.

- The client runs campaigns on Meta (Facebook, Instagram, WhatsApp), LinkedIn and per-campaign or per-event landing pages.
- The client currently uses a third-party SaaS CRM and fears data theft. **Data ownership, access control and auditability must be visibly strong.**
- Phase 1 scope: complete CRM, Meta and LinkedIn lead capture, landing pages, WhatsApp inbox, rule-based automations, dashboards with charts and tables.
- **No AI in Phase 1.** One clearly labelled "Phase 2 preview" page with mocked output is allowed (section 7.15).
- No calling automation of any kind. Humans call. The CRM may log calls manually.

The demo must look like a premium, trustworthy enterprise product. It must not look like a template or a basic admin panel.

## 2. Hard constraints

1. **Zero cost.** Use only free tiers and open-source libraries. No paid API, no paid service, no credit card. If something needs money, stop and ask.
2. **Synthetic data only.** All seeded people, phone numbers and messages are fake. Mark every seeded contact `is_demo_seed = true` and block all real outbound messages to them. Live WhatsApp sends go only to numbers in `WHATSAPP_ALLOWLIST`.
3. **Be honest in the UI.** Every integration shows its real mode: `Live`, `Simulated` or `Not connected`. Never label a simulated integration as live. Seeded charts carry a small "Sample data" badge when `DEMO_MODE=true`.
4. **Server-side authorisation.** Roles, masking and scoping are enforced in server code and database queries, never only in the UI.
5. Pin dependency versions. Use current stable versions and follow the installed version's official docs (this project targets Next.js 16, where `proxy.ts` replaces `middleware.ts`).
6. Write all UI copy in English. Seed templates also in Kannada (flag them as "needs native-speaker review").
7. Do not copy third-party images, logos or trademarks. Use a text logo "Royal Infra Realty" with a simple monogram, and generated SVG or gradient placeholders for imagery.

## 3. Stack (fixed)

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, `/frontend`), Fastify 5 (Node API, `/backend`), TypeScript strict, Node 22 LTS |
| UI | Tailwind CSS, shadcn/ui, lucide-react, sonner (toasts), cmdk (command palette), next-themes |
| Data UI | TanStack Table and TanStack Query, dnd-kit (Kanban), Recharts via shadcn charts, Apache ECharts only for the funnel and the heatmap |
| Forms & Contracts | react-hook-form and zod; `fastify-type-provider-zod` + `openapi-typescript` typed client |
| Database | PostgreSQL on Neon free tier (or local Postgres 18), Drizzle ORM and drizzle-kit migrations in `/backend`, `pg_trgm` extension |
| Auth | Better Auth (email and password, cookie sessions) hosted in `/backend`, proxied first-party via `/frontend` `/api/*` rewrite |
| Files and PDFs | `qrcode` for QR codes, `@react-pdf/renderer` for cost sheets, papaparse for CSV |
| Live updates | TanStack Query polling every 3 to 5 seconds (no websockets) |
| Scheduler | `/api/cron/tick` endpoint on `/backend` (see section 9) |
| Hosting | Path A: Netlify free (`/frontend`) + Render free (`/backend`) + Neon free (PostgreSQL); Path B: Docker Compose VPS |
| Tests | Vitest for unit tests (per project), Playwright (`/e2e`) for end-to-end tests |

### Project structure (split `/frontend` + `/backend`, clean boundaries)
```
frontend/
  src/app/                     Next.js routes only (auth, crm, lp/[slug], checkin/[eventId])
  src/features/<domain>/       components, hooks, queries
  src/components/{ui,layout,charts}
  src/lib/                     openapi-typescript client, env.ts, format, permissions
backend/
  src/server.ts & src/app.ts   Fastify entrypoint and builder
  src/config/                  validated env (only place reading process.env), constants
  src/middleware/              session, authz, cors, helmet, rate-limit, request-id, errors, audit
  src/modules/<domain>/        routes, controller, service, repository, schemas, serializers
  src/auth/                    Better Auth Fastify configuration
  src/integrations/            whatsapp, meta-leads, linkedin, capi adapters
  src/automation/ & src/jobs/  rule engine & scheduled jobs
  src/db/{schema,client,seed}/ Drizzle schema, client, modular deterministic seed
  drizzle/                     SQL migrations
  scripts/                     migrate, seed, create-user, export-openapi
e2e/                           Playwright tests (starts both servers)
```
Keep each integration behind an adapter interface (`parseInbound`, `send`, `fetchLead`), so the simulated version can be replaced by the real one later without touching the UI.

### Environment variables (`backend/.env.example` and `frontend/.env.example`)
Backend: `PORT`, `HOST`, `FRONTEND_URL`, `BETTER_AUTH_URL`, `APP_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `DEMO_MODE`, `DEMO_PASSWORD`, `DEMO_TIME_SCALE`, `CRON_SECRET`, `WHATSAPP_MODE`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ALLOWLIST`, `META_APP_SECRET`, `META_GRAPH_VERSION`, `META_CAPI_MODE`.
Frontend: `BACKEND_URL` (server-only), `NEXT_PUBLIC_APP_NAME`.

## 4. Design system and UX quality bar

- **Look:** calm, premium, dense-but-airy enterprise SaaS. Warm charcoal (`#292722`, the client's site theme colour) as the primary dark, off-white surfaces, one restrained gold accent for highlights and primary buttons, semantic colours for status. Full light and dark themes.
- **Typography:** Inter (or Geist). Tabular numerals in all tables and KPIs. Clear hierarchy: page title, subtitle, section headers.
- **Layout:** collapsible left sidebar with grouped navigation, top bar with global search, notification bell, quick-create menu and user menu. Breadcrumbs. Right-side drawers for quick views. Sticky table headers.
- **Command palette** (Ctrl/Cmd+K): jump to pages and leads, quick actions (new lead, new task, simulate lead).
- **Keyboard shortcuts** for the inbox and lead list (documented in a help dialog).
- **States:** every list and chart has skeleton loading, a helpful empty state and an error state. Optimistic updates for stage changes, assignment and task completion.
- **Charts:** one consistent palette, tooltips, legends, accessible labels, number formatting in Indian style (lakh, crore) with `en-IN`.
- **Responsive:** fully usable on laptop, tablet and phone (agents use phones). Installable PWA (manifest, icons, minimal service worker for the app shell).
- **Accessibility:** keyboard navigable, focus rings, ARIA labels, contrast AA.
- **Micro-interactions:** subtle only (transitions under 200 ms). No gimmicks.

## 5. Roles, permissions and privacy controls

| Capability | Owner/Admin | Manager | Agent | Marketing (agency) |
|---|---|---|---|---|
| See all leads | Yes | Yes | Own and assigned only | Aggregates only |
| Full phone and email | Yes | Yes | Masked (`98•••••210`), with a logged "Reveal" | Never |
| Export CSV | Yes (logged) | Admin-approved | No | Aggregated reports only |
| Reports and dashboards | All | All | Own performance | Campaign and ROI only |
| Inbox | All | All | Own | No |
| Campaigns and landing pages | Yes | Yes | No | Yes |
| Security centre, settings | Yes | Limited | No | No |

- **Reveal number:** an agent clicks "Reveal", a reason is optional, and the action is written to the audit log and rate-limited (default 25 per day). Click-to-WhatsApp from the CRM works without revealing the number.
- Masking happens in the API serialiser. Masked fields are never sent to the browser for roles that must not see them.
- **Audit log** records: login, logout, lead viewed (agents), reveal, export, stage change, assignment, role change, setting change, deletion request, session revoke. Entries are append-only.
- **Consent ledger:** every lead has a consent record (source, timestamp, notice text version, channel).
- **Quick revoke:** an admin can revoke a user's sessions instantly and bulk-reassign their leads. This powers the "agent resigns" demo (section 11).
- Seed four demo users (one per role) plus six agents. `DEMO_PASSWORD` applies when `DEMO_MODE=true`.

## 6. Data model (Drizzle, all tables carry `org_id`, seeded with a single organisation)

- `users`, `sessions`, `roles` (enum), `teams`
- `contacts` and `contact_identities` (`phone_e164`, `wa_id`, `bsuid` (nullable), `ig_id`, `psid`, `meta_lead_id`, `linkedin_lead_id`). **A phone number is not the only identity**, because WhatsApp users may appear without one.
- `leads` (contact, project interest, budget range, preferred language, locality, buyer type: end user, investor, NRI, weekend home; stage, owner, source, campaign, ad set, creative, landing page, UTM fields, tags, score, status, lost reason)
- `lead_events` (timeline: created, message, call logged, stage changed, assigned, visit, note, reveal, etc.)
- `projects` (name, city, type: plotted layout or farm land, RERA status: `registered` or `not_applicable`, RERA number, brochure), `layouts`, `plots` (number, size in sq ft, facing, price per sq ft, status: available, hold, booked, sold, hold expiry, plot position for the board) and `parcels` (farm land: survey number, area, unit)
- `bookings` (lead, plot, token amount, schedule), `payments` (milestones, due dates, status)
- `campaigns` (channel, objective, budget, locality, project), `creatives`, `ad_spend_daily`
- `landing_pages` (slug, template, language, content JSON, campaign, project, views, submissions), `events` (marketing events), `event_registrations`
- `conversations` and `messages` (channel: whatsapp, instagram, messenger; direction; status: sent, delivered, read, failed; template id; media), `message_templates`
- `tasks`, `site_visits` (slot, capacity, pickup point, group trip id, outcome), `visit_feedback`
- `automation_rules` (JSON definition), `automation_runs`, `scheduled_jobs`
- `notifications`, `audit_logs`, `consent_records`, `capi_events`, `settings`, `integration_status`

Indexes on every foreign key and filter column. `pg_trgm` index on lead and contact names.

**Units helper (`lib/units`):** canonical storage in sq ft. 1 acre = 43,560 sq ft, 1 gunta = 1,089 sq ft (40 guntas = 1 acre), 1 cent = 435.6 sq ft, 1 sq yd = 9 sq ft, 1 sq m = 10.7639 sq ft. Show any area in the user's preferred unit.

## 7. Modules and acceptance criteria

### 7.1 Dashboard (manager overview)
- KPI cards with period-over-period deltas: leads, contacted %, average first-response time, visits scheduled, visits completed, bookings, cost per lead, cost per site visit.
- Charts: leads over time (stacked area by source), sales funnel, source split (donut), response-time distribution (histogram), top campaigns table with sparkline and cost per visit, locality demand bar, agent leaderboard.
- Live activity feed and an alerts panel (untouched leads past SLA, overdue tasks, today's visits, plot holds about to expire). All auto-refresh.
- Date-range picker with compare-to-previous.

### 7.2 Leads
- Server-side paginated table: search, multi-filters (stage, source, campaign, project, owner, locality, tags, date), column chooser, saved views, bulk actions (assign, stage, tag), CSV import with column mapping and dedupe preview, CSV export (permissioned and logged).
- **Lead detail** (full page and quick drawer): header with stage control, owner, masked contact, score chip (rule-based: hot, warm or cold with reason chips); tabs: Overview, Conversation, Tasks, Site visits, Notes and documents, Activity timeline, Booking. Attribution panel showing campaign, creative, landing page and UTM. Interested plots. "Send brochure" and "Create cost sheet PDF".
- **Dedupe:** exact on phone or email, fuzzy suggestions on name plus locality (`pg_trgm`). Merge UI with field-by-field choice and a timeline merge. A re-enquiry adds a "Re-enquired" event instead of creating a duplicate.
- Phone numbers normalised to E.164 (+91 default).
- Rule-based score (budget fit, visit intent keywords, response speed, source quality). Label it "Rule-based. AI scoring arrives in Phase 2."

### 7.3 Pipeline
- Kanban with stages: New, Contacted, Qualified, Visit Scheduled, Visited, Negotiation, Booked, Lost. Drag and drop with optimistic updates. Moving to Lost requires a reason (dropdown plus note). Moving to Booked opens the booking flow.
- Column totals (count and value), WIP highlights, card shows source icon, locality, owner avatar, time since last touch, and SLA warning.
- Table view toggle and filters.

### 7.4 Inventory (plots and farm land)
- Projects list with RERA badge (registered with number, or "Not applicable (as declared by company)"), sales progress bar and plot status mix.
- **Plot board:** generated SVG layout grid per project, colour-coded by status; click opens a detail panel (size, facing, price per sq ft, total, status). Filters by size, facing, price. Farm parcels shown as cards with area in acres and guntas.
- Actions: Hold (default 48 h, auto-release by scheduler), Release, Book. Booking creates a payment schedule (editable milestones), a booking record and a downloadable cost-sheet and booking-acknowledgement PDF that includes the RERA number when the project is registered.
- Documents list per project (placeholder PDFs): brochure, layout plan, approvals. "Share on WhatsApp" sends via the inbox adapter.

### 7.5 Campaigns and landing pages (real, working end to end)
- **Campaign manager:** channel (Meta, LinkedIn, Google, Offline, Event), objective, budget, target localities, project. Performance panel pulling from `ad_spend_daily`.
- **Landing page builder:** form-based editor with live preview. Three templates (plotted layout, farm land, NRI investor). Sections: hero, highlights, location advantages, plot sizes and starting price, gallery (generated placeholders), EMI calculator, FAQ, sticky WhatsApp button, lead form. EN and KN language toggle.
- **Public page `/lp/[slug]`:** fast, mobile-first, no CRM chrome. Form: name, phone, email (optional), budget, interested project, preferred language, **consent checkbox with notice text**. Captures UTM, `fbclid`, `gclid` and referrer. Honeypot, rate limit, zod validation.
- Submit creates or merges a lead, writes a consent record, fires automations, and shows a thank-you page. The lead appears in the dashboard live within seconds.
- QR code generator per page and per event. Page analytics: views, submissions, conversion rate.

### 7.6 Inbox (WhatsApp, Instagram, Messenger)
- Three-pane layout: conversation list (filters: Unassigned, Mine, Needs reply, channel, unread), thread, and lead context panel with quick actions (create task, schedule visit, change stage, assign).
- Composer with template picker (variables auto-filled), saved quick replies, internal notes (visually distinct), send brochure.
- **24-hour window indicator.** Outside the window, free text is disabled and only templates can be sent.
- Delivery states (sent, delivered, read) shown as ticks. In simulated mode, progress automatically after short delays.
- Unread badges, assignment, keyboard shortcuts, search. Instagram and Messenger are simulated; WhatsApp supports `live` mode (section 8).
- Every template for a RERA-registered project automatically appends the RERA footer. The composer blocks marketing templates for a registered project that is missing its RERA number.

### 7.7 Site visits and events
- Calendar (week and month) plus list. Visit slots with capacity, pickup points, group trips and cab or vehicle notes. Reminder automations at 24 h and 2 h. Outcomes: attended, no-show, rescheduled. Post-visit feedback form (rating, interest level, notes).
- **Events:** create an event (date, venue, project), which auto-creates a landing page and QR. Registrations list. **Public check-in page `/checkin/[eventId]`** (mobile-friendly: search by name or phone, per-attendee QR ticket). Per-event ROI (spend, registrations, attended, visits, bookings).

### 7.8 Automations (rule-based)
- See section 9. UI: rule list with toggles and stats, a form-based builder (trigger, conditions, actions, delays), a "Test on a lead" dry run, and an execution log with filters.

### 7.9 Reports and analytics
- Presets: **Marketing ROI** (by campaign, creative, locality and event: spend, impressions, clicks, leads, cost per lead, qualified leads, cost per qualified lead, visits, cost per visit, bookings, cost per booking), funnel conversion, agent performance, response times, lost reasons, source quality heatmap (campaign × stage), plot sales velocity per project, demand by locality versus inventory.
- Filters, compare periods, saved reports, CSV export (permissioned and logged). The Marketing role sees only the ROI and campaign reports, with masked contacts.

### 7.10 Integrations hub
- One card per integration with a status chip (Live, Simulated, Not connected), setup checklist, webhook URL and verify token (WhatsApp), required permissions list, recent events log with raw payload viewer, and a "Test connection" button.
- Cards: WhatsApp Cloud API, Meta Lead Ads, Instagram and Messenger, LinkedIn Lead Gen Forms (note that real access needs a separate approved application), website and landing pages, Meta Conversions API (simulated event log showing stage-to-event mapping and payloads), Ad-spend sync (CSV upload and "Sync now" which adds mock daily rows).

### 7.11 Security and privacy centre (a pitch showpiece)
- Role and permission matrix, active sessions with revoke, audit log viewer with filters and export (admin), per-lead "who accessed this" panel, masking and export policy toggles, consent ledger, deletion request workflow (anonymises a lead, logged), backup status card marked "Demo", and a "Your data, your control" panel describing the production design (private server in India, daily backups, 72-hour breach process). Phrase these as design commitments, not certifications.

### 7.12 Settings
- Team and roles, pipeline stages, lead sources, message templates (EN, KN), assignment rules, working hours and SLA, branding, units preference.

### 7.13 Notifications
- Bell with unread count, toasts for new leads (optional sound), SLA breach and visit alerts.

### 7.14 Search
- Global search over leads, contacts, projects, plots and conversations.

### 7.15 Phase 2 preview (one page)
- Clearly labelled "Preview, shown with sample output". Mocked cards for: lead summary, suggested reply in Kannada, lead score with reasons, weekly "why we lose deals" insight, dormant-lead revival list. No AI calls. A "Coming in Phase 2" banner.

## 8. Integrations and adapters

- **WhatsApp:** `WHATSAPP_MODE=simulated` by default. `live` uses the WhatsApp Cloud API with Meta's free test number.
  - `GET /api/webhooks/whatsapp` for verification. `POST` with `X-Hub-Signature-256` validation using `META_APP_SECRET`. Store raw payloads. Handle duplicates (unique event key).
  - Sending uses the Graph API at `META_GRAPH_VERSION`. First outbound contact must be a template (use the default `hello_world` template in live mode). Free text only inside the 24-hour window. Only allowlisted recipients. Log API errors visibly.
  - Identity: match by `wa_id` or phone, and store `bsuid` if present. If no phone is available, show "Phone not shared" and offer a "Request phone number" message.
- **Meta Lead Ads, Instagram, Messenger, LinkedIn:** simulated adapters with endpoints in the documented payload shape, kept isolated in adapters. Meta Lead Ads store the 15 to 17 digit `leadgen_id` as `meta_lead_id`. The simulator creates realistic leads with attribution.
- **Conversions API:** simulated. When a lead reaches a configured stage (default: Qualified, Visit Completed, Booked), write a `capi_events` row with the payload that would be sent, visible on the integrations page.
- Every adapter exposes `mode()` and the UI reads it. Nothing claims "Live" unless it is.

## 9. Automation engine and scheduler

- Rules are JSON: `trigger` (lead_created, stage_changed, message_received, no_activity_for, visit_in, hold_expiring, task_overdue), `conditions` (source, project, language, locality, budget, tags, working hours), `actions` (send_template, assign (round_robin | by_project | by_language | least_loaded), create_task, change_stage, add_tag, notify, wait). Execute with a small in-house interpreter. No external workflow engine.
- Delays create `scheduled_jobs`. `/api/cron/tick` (protected by `CRON_SECRET`) processes due jobs, is idempotent and safe to run concurrently.
- Tick sources: (a) GitHub Actions cron every 5 minutes, (b) in `DEMO_MODE`, the app calls tick on a throttled client poll (at most once per 10 s), (c) "Run now" button in Demo Control. `DEMO_TIME_SCALE` compresses delays (for example 60 turns 1 hour into 1 minute).
- **Seeded rules:** instant welcome (language-aware), assignment by project and language with fair rotation, follow-up cadence (day 1, 3, 7 if no reply), untouched-lead SLA alert (default 15 min), visit reminders (24 h, 2 h), no-show recovery, hold auto-release, rule-based intent tagger (keywords such as price, visit, loan, NRI).
- Every run is logged with inputs, decisions and outcome.

## 10. Seed data (deterministic, seeded RNG, re-runnable)

- **Projects (fictional sample names, kept in `seed/projects.ts` so they can be renamed to the client's real ones):** Royal Greens (Devanahalli, 142 plots, registered), Royal Heritage Layout (Mysuru, 220 plots, registered), Royal Meadows (Gadag, 96 plots, registered), Royal Farms (Gundlupet, farm parcels of 1 to 5 acres, RERA "Not applicable (as declared by company)"). Use clearly fake RERA numbers like `PRM/KA/RERA/DEMO/0001`.
- 90 days of history. About 480 leads with weekend spikes. Funnel about: contacted 78%, qualified 36%, visit scheduled 22%, visited 14%, booked 4% (about 19 bookings).
- Sources and campaigns with believable differences: Meta Lead Ads (volume), Click-to-WhatsApp (cheap, lower quality), LinkedIn (higher cost per lead, better quality for NRI and farm-land investors), landing pages, events, referrals. Daily spend rows with realistic cost per lead ranges. Three creatives per Meta campaign.
- Indian names (Kannada, Hindi and English mix). Localities such as Whitefield, Hebbal, Yelahanka, Devanahalli, Sarjapur Road, Electronic City, Jayanagar, Marathahalli, Hoskote, Mysuru, Hubballi, plus NRI leads (Dubai, Singapore, USA).
- 6 agents, 1 manager, 1 owner, 1 marketing user. About 40 conversations with believable multi-turn messages (EN, KN, HI, Hinglish). 8 events (6 past, 2 upcoming), about 70 visits with outcomes, tasks, notes, bookings with payment schedules, an audit log, consent records, and automation runs.
- Fake phone numbers must never receive real messages (`is_demo_seed`).

## 11. Demo Control panel and Presenter mode (admin only, `DEMO_MODE`)

- **Simulate:** a Meta Lead Ad lead (pick campaign), a LinkedIn lead, a landing-page submission, a Click-to-WhatsApp enquiry (with referral data), an Instagram DM, a batch of N leads.
- **Simulate customer reply:** choose a scripted reply (EN, KN, HI) for a chosen conversation.
- **Time:** run tick now, speed multiplier.
- **"Agent resigns" scenario:** pick an agent, revoke sessions, bulk reassign leads, then show the resulting audit entries.
- **Reset and reseed** with confirmation. Quick role switcher (log in as Owner, Manager, Agent, Marketing).
- **Presenter mode:** a collapsible side checklist with the 6-step pitch script, each step deep-linking to the right page: (1) landing page submit, (2) lead appears and welcome goes out, (3) inbox two-way chat, (4) agent view with masked numbers and revoke, (5) ROI dashboard, (6) security centre.

## 12. Testing and quality gates

- Vitest: phone normalisation, units, dedupe matching, assignment strategies, automation condition evaluation, masking serialiser, hold expiry.
- Playwright: (1) landing page submit to lead, consent record and welcome message, (2) drag a lead across the Kanban, (3) hold and book a plot with PDF, (4) agent cannot see full phone or export, reveal gets logged, (5) revoke a user's session.
- Gates before every milestone is called done: `typecheck`, `lint`, `test`, `build` pass; no console errors on the main pages; pages load in under 2 seconds on seeded data; keyboard-accessible.

## 13. Deployment and deliverables

- Free deployment (Netlify and Neon). `README.md` with: setup, env vars, seeding, deploying, switching WhatsApp to live mode (create a Meta app, add the test number, allowlist recipients, set the webhook), the demo script, and a "simulated vs real" table.
- `.env.example`, `seed` script, `docs/architecture.md` (one diagram), `docs/demo-script.md`.
- Keep the schema and server code portable to plain Postgres on a VPS (no Neon-specific features).

## 14. Milestones (stop after each)

- **M0 Foundation:** repo, tooling, CI, Drizzle schema v1 and migrations, Better Auth, env handling, design tokens, app shell, theming.
- **M1 Core shell and seed:** roles and permissions helper, masking serialiser, audit logging, seed script with all data, login with demo role switch.
- **M1.5 Split frontend and backend:** separate `/frontend` (Next.js 16 UI + typed OpenAPI client + `/api/*` rewrite) and `/backend` (Fastify 5 + Drizzle + Better Auth + OpenAPI), ESLint boundary rules, Docker/Netlify/Render configs, and `/e2e` Playwright suite. All subsequent milestones (M2–M10) follow this split architecture.
- **M2 Leads and pipeline:** lead table, detail, dedupe and merge, import and export, Kanban, tasks, notes.
- **M3 Inventory and bookings:** projects, plot board, farm parcels, hold and booking, PDFs.
- **M4 Campaigns, landing pages and ingestion:** campaign manager, builder, public pages, forms, QR, adapters for Meta, LinkedIn and Instagram (simulated).
- **M5 Inbox and WhatsApp:** inbox UI, templates, 24-hour window, simulated mode, live mode and webhook, RERA footer guard.
- **M6 Automations and scheduler:** engine, builder UI, tick endpoint, notifications, SLA alerts.
- **M7 Visits and events:** calendar, slots, reminders, event check-in, per-event ROI.
- **M8 Dashboards and reports:** every chart and report in 7.1 and 7.9, saved views, exports.
- **M9 Security centre:** audit viewer, sessions, consent ledger, deletion workflow, policy toggles, Marketing role.
- **M10 Demo control, polish and ship:** Demo Control, Presenter mode, Phase 2 preview, global search, command palette, PWA, performance and accessibility pass, e2e tests, README, deployment.

## 15. Out of scope for this demo

AI features (beyond the labelled preview), any calling or telephony, payment gateway, portal integrations (99acres and similar), real LinkedIn or Meta Lead Ads connections, email sending, multi-tenant onboarding.