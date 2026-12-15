# Architecture Overview

## Request Lifecycle

```text
Browser (localhost:3000 / Netlify HTTPS)
  │
  ├── Page navigation (/dashboard, /leads, ...)
  │     └── Next.js proxy.ts checks session cookie presence
  │           └── Server Component calls BACKEND_URL/api/session or /api/dashboard/overview (forwards Cookie)
  │
  └── API / Auth call (/api/auth/*, /api/leads, /api/audit-logs, ...)
        └── Next.js rewrite (/api/:path* -> ${BACKEND_URL}/api/:path*)
              └── Fastify Security Middleware (Helmet, CORS, Origin check, Request ID, Rate limit)
                    └── Route Handler + Zod Validation
                          └── Session + Authz Middleware (role & owner scope)
                                └── Service -> Repository -> Drizzle ORM -> PostgreSQL 18
```

Webhooks (`/api/webhooks/whatsapp`, `/api/webhooks/meta-leads`, `/api/webhooks/linkedin-leads`) and health/readiness probes (`/api/health`, `/api/ready`) hit the Fastify backend directly.

## Where Do I Put X?

| Concern | Location |
|---|---|
| Next.js page / route layout | `frontend/src/app/...` |
| Domain UI components, hooks, client queries | `frontend/src/features/<domain>/{components,hooks,queries}` |
| Reusable UI primitives, shell, charts | `frontend/src/components/{ui,layout,charts}` |
| Typed API client & OpenAPI types | `frontend/src/lib/{api-client.ts, api-types.ts}` |
| Frontend env variables (`BACKEND_URL`, `NEXT_PUBLIC_*`) | `frontend/src/lib/env.ts` |
| Fastify entrypoint & graceful shutdown | `backend/src/server.ts`, `backend/src/app.ts` |
| Backend env validation & constants | `backend/src/config/{env.ts, constants.ts}` |
| Auth, CORS, rate limit, request ID, error JSON | `backend/src/middleware/*` |
| Backend domain endpoints & business logic | `backend/src/modules/<domain>/{routes,controller,service,repository,schemas,serializers}.ts` |
| Better Auth server configuration | `backend/src/auth/index.ts` |
| Drizzle schema, migrations, seed | `backend/src/db/{schema,client,seed}`, `backend/drizzle/` |
| Production CLI scripts (migrate, seed, create-user) | `backend/scripts/` |
| External adapters (WhatsApp, Meta, LinkedIn, CAPI) | `backend/src/integrations/<provider>/` |
| End-to-end Playwright specs | `e2e/tests/` |

## Dependency Boundary Rules (Enforced by ESLint)

1. **`frontend` must never import** `pg`, `drizzle-orm`, `drizzle-kit`, `fastify`, `@fastify/*`, `pino`, `dotenv`, server-side `better-auth`, or any file from `backend/`.
2. **`backend` must never import** `next`, `react`, `react-dom`, or any file from `frontend/`.
3. **No relative cross-project imports** between `frontend/` and `backend/`.
4. **`process.env` is restricted** to `backend/src/config/` (`drizzle.config.ts`) and `frontend/src/lib/env.ts` (`next.config.ts`).
