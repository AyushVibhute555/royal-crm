# Project rules (Royal Infra Realty CRM demo)

Source of truth: `PROJECT_SPEC.md` at the repo root. If a rule here conflicts with the spec, ask the user.

## Non-negotiables
- Zero cost: free tiers and open-source only. Never add a paid dependency or service.
- Synthetic data only. Never send real messages to seeded contacts. Live WhatsApp goes only to `WHATSAPP_ALLOWLIST`.
- Be honest in the UI: show `Live`, `Simulated` or `Not connected` for every integration. Show "Sample data" on seeded charts.
- Authorisation, masking and scoping are enforced server-side. Never rely on the UI to hide data.
- No AI features in Phase 1 (except the labelled preview page). No calling automation.

## Code
- TypeScript strict. No `any` without a comment. Validate all external input with zod.
- Follow the installed Next.js version's docs (Next.js 16: `proxy.ts`, not `middleware.ts`).
- Pin dependency versions. Ask before adding any dependency not listed in the spec.
- Keep files focused (under about 300 lines). Put business logic in `backend/src/modules/*`, not in frontend components.
- Keep integrations behind adapters in `backend/src/integrations/*`. Keep schema and queries portable to plain Postgres.
- Enforce project boundaries: `frontend` never imports `pg`, `drizzle-orm`, server `better-auth`, or `backend/*`; `backend` never imports `next`, `react`, or `frontend/*`; `process.env` is read only in `backend/src/config/` and `frontend/src/lib/env.ts`.
- No secrets in the repo. Update `backend/.env.example` or `frontend/.env.example` whenever a variable is added.

## UI
- Premium, calm enterprise look, warm charcoal plus restrained gold, light and dark themes.
- Every list and chart needs loading, empty and error states. Use `en-IN` number formatting.
- Responsive and keyboard accessible.

## Working method
- Use Planning mode. Produce an implementation plan for the current milestone before editing files.
- Work one milestone at a time. Do not start the next milestone until the user says "continue".
- Before calling a milestone done: run typecheck, lint, tests and build; open the app with the browser agent, walk through the milestone's features, fix visible bugs; attach screenshots in the walkthrough; commit.
- Do not rewrite working modules. Make targeted edits. Do not refactor unrelated code.
- Conserve quota: avoid re-reading large files, avoid repeated full rebuilds, and keep one task per conversation.
- If blocked or if something would cost money, stop and ask.