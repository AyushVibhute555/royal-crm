# Royal Infra Realty Lead CRM (Phase 1 Demo)

Private, self-hosted lead generation, inventory, WhatsApp inbox, and marketing ROI CRM for **Royal Infra Realty** (Bengaluru, Mysuru, Gadag, Gundlupet).

## Repository Layout

```text
RoyalCRM/
├─ frontend/                  Next.js 16 App Router UI (port 3000)
├─ backend/                   Fastify TypeScript API, Drizzle ORM, Better Auth (port 4000)
├─ e2e/                       Playwright end-to-end tests starting both apps
├─ docs/                      Architecture and deployment guides
├─ docker-compose.yml         Full local/VPS stack (frontend + backend + Postgres 18)
├─ .github/workflows/ci.yml   Separate CI jobs for backend, frontend, and e2e
└─ package.json               Workspace convenience scripts (dev:all, build:all, test:all)
```

## Quick Start (Local Development)

1. **Install dependencies** in each project (and root for `concurrently` / Playwright):
   ```bash
   npm ci
   npm --prefix backend ci
   npm --prefix frontend ci
   ```
2. **Configure environment files** (never commit `.env` files):
   - Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`, `BETTER_AUTH_SECRET`, and `DEMO_PASSWORD`.
   - Copy `frontend/.env.example` to `frontend/.env` (`BACKEND_URL=http://localhost:4000`).
3. **Run database migrations and seed demo data:**
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. **Start both servers:**
   ```bash
   npm run dev:all
   ```
   - Frontend UI: `http://localhost:3000`
   - Backend API: `http://localhost:4000`
   - OpenAPI spec: `http://localhost:4000/api/openapi.json`

## Test database isolation

Vitest and Playwright require `DATABASE_URL_TEST`. The test database name must
end in `_test`; the application refuses to start against another database in
test mode. Only the database name is logged, never the connection URL.

```powershell
Set-Location C:\Users\ayush\RoyalCRM
$env:DATABASE_URL_TEST="postgresql://user:password@localhost:5432/royalcrm_test"
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
npm run test:all
npm run test:e2e
npm run db:counts
```

Playwright uses fixed test ports:

- Backend: `http://localhost:4100`
- Frontend: `http://localhost:3100`

Playwright fails if either port is occupied and never reuses a running server.

## Quality Gates

- `npm run typecheck:all`
- `npm run lint:all` (enforces frontend/backend boundary rules and `process.env` scoping)
- `npm run test:all`
- `npm run build:all`
- `npm run test:e2e`

## Documentation

- [Architecture Guide](docs/architecture.md)
- [Deployment Guide](docs/deployment.md)
- [Backend README](backend/README.md)
- [Frontend README](frontend/README.md)
- [Project Specification](PROJECT_SPEC.md)
