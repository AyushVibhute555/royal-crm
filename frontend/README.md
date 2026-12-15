# Royal Infra Realty CRM — Frontend (`/frontend`)

Next.js 16 (App Router, React 19, TypeScript strict, Tailwind CSS v4) UI application.

## Responsibilities

- Renders all CRM views under `src/app/` and domain UI components under `src/features/<domain>/`.
- Rewrites `/api/:path*` to `${BACKEND_URL}/api/:path*` via `next.config.ts` so browser requests and Better Auth cookies remain first-party.
- Uses a typed OpenAPI client generated from `../backend/openapi.json` (`src/lib/api-types.ts` + `src/lib/api-client.ts`).
- Enforces boundary rules via ESLint: no `pg`, `drizzle-orm`, server `better-auth`, or `/backend` imports; `process.env` is read only inside `src/lib/env.ts` and `next.config.ts`.

## Scripts

- `npm run dev` — Starts Next.js on `http://localhost:3000`
- `npm run build` — Production build (`next build`)
- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — ESLint including project boundary rules
- `npm run test` — Vitest unit tests
- `npm run generate:api` — Regenerates `src/lib/api-types.ts` from `../backend/openapi.json`
