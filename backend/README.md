# Royal Infra Realty CRM — Backend (`/backend`)

Fastify 5 + TypeScript strict REST API server, Drizzle ORM + PostgreSQL 18 migrations, and Better Auth.

## Responsibilities

- Exposes typed Zod-validated routes (`fastify-type-provider-zod`) and serves OpenAPI 3.0.3 JSON at `/api/openapi.json`.
- Hosts Better Auth (`/api/auth/*`, `/api/session`, `/api/demo/role-switch`) with PostgreSQL session storage, disabled public sign-up, and login rate limiting.
- Enforces server-side RBAC, lead ownership scoping, API contact masking (`owner_admin`, `manager`, `agent`, `marketing`), and immutable `audit_logs` (PostgreSQL `BEFORE UPDATE OR DELETE` trigger).
- Owns Drizzle schema, migrations (`drizzle/`), deterministic seed (`src/db/seed/`), integration adapters (`src/integrations/`), automation (`src/automation/`), and scheduled jobs (`src/jobs/`).

## Scripts

- `npm run dev` — Starts Fastify on `http://localhost:4000` (`tsx watch`)
- `npm run build` — Compiles TypeScript to `dist/`
- `npm run start` — Runs compiled server (`node dist/src/server.js`)
- `npm run db:generate` — Generates Drizzle SQL migrations
- `npm run db:migrate` — Runs migrations in dev (`tsx scripts/migrate.ts`)
- `npm run db:migrate:prod` — Runs migrations in production with zero devDependencies (`node dist/scripts/migrate.js`)
- `npm run db:seed` — Runs deterministic demo seed (`DEMO_MODE=true` required)
- `npm run db:create-user` — CLI fixture user creation/cleanup
- `npm run openapi:export` — Writes `openapi.json` for frontend client generation
- `npm run typecheck` / `npm run lint` / `npm run test`
