# Deployment Guide

Royal Infra Realty CRM supports two free/low-cost deployment topologies:
- **Path A:** Netlify Free (Frontend) + Render Free (Backend) + Neon Free (PostgreSQL)
- **Path B:** Any Linux VPS with Docker Compose (Frontend + Backend + PostgreSQL 18)

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Default / Example | Purpose |
|---|---|---|---|
| `NODE_ENV` | Yes | `production` | Enables secure cookies & production logging |
| `PORT` | Yes | `4000` (`10000` on Render) | HTTP listen port |
| `HOST` | Yes | `0.0.0.0` | Listen interface |
| `DATABASE_URL` | Yes | `postgresql://...` | PostgreSQL 18 or Neon connection string |
| `BETTER_AUTH_SECRET` | Yes | 32+ char random string | Session signing secret |
| `FRONTEND_URL` | Yes | `https://royalcrm.netlify.app` | Exact origin allowed by CORS & origin guard |
| `BETTER_AUTH_URL` | Yes | `https://royalcrm.netlify.app` | Public origin seen by browser (via Next rewrite) |
| `APP_URL` | No | `https://royalcrm-api.onrender.com` | Backend service base URL |
| `DEMO_MODE` | No | `true` / `false` | Enables `/api/demo/role-switch` and `db:seed` |
| `DEMO_PASSWORD` | If `DEMO_MODE=true` | Min 8 chars | Password assigned to seeded demo accounts |
| `DEMO_TIME_SCALE` | No | `1` | Compresses automation wait delays |
| `CRON_SECRET` | No | Random secret | Protects `/api/cron/tick` |
| `WHATSAPP_MODE` | No | `simulated` | `simulated` or `live` |
| `WHATSAPP_PHONE_NUMBER_ID` | If live | `""` | Meta WhatsApp Cloud API phone ID |
| `WHATSAPP_ACCESS_TOKEN` | If live | `""` | Meta Cloud API bearer token |
| `WHATSAPP_VERIFY_TOKEN` | If webhook | `""` | Webhook hub verify token |
| `WHATSAPP_ALLOWLIST` | If live | `""` | Comma-separated E.164 recipient allowlist |
| `META_APP_SECRET` | If webhook | `""` | HMAC SHA-256 webhook signature secret |
| `META_GRAPH_VERSION` | No | `v27.0` | Meta Graph API version |
| `META_CAPI_MODE` | No | `simulated` | `simulated` or `live` |

### Frontend (`frontend/.env`)

| Variable | Required | Example | Purpose |
|---|---|---|---|
| `BACKEND_URL` | Yes | `https://royalcrm-api.onrender.com` | Server-only rewrite target for `/api/:path*` and SSR calls |
| `NEXT_PUBLIC_APP_NAME` | No | `Royal Infra Realty` | Public title/branding |

---

## Path A: Netlify Free + Render Free + Neon Free

1. **Provision Neon PostgreSQL:**
   - Create a free Neon project (Mumbai/Singapore region recommended for India).
   - Copy the pooled/direct connection string into `DATABASE_URL`.
2. **Deploy Backend on Render (`backend/render.yaml`):**
   - Connect repo on Render, select **Blueprint** or Web Service with Root Directory `backend`.
   - Build command: `npm ci && npm run build`
   - Start command: `npm run db:migrate:prod && npm run start`
   - Health check path: `/api/health`
   - Set all required backend env vars (`FRONTEND_URL` and `BETTER_AUTH_URL` must match your Netlify HTTPS URL).
3. **Seed Demo Data (one-off, only when `DEMO_MODE=true`):**
   - From Render shell or locally pointing to Neon `DATABASE_URL`:
     ```bash
     npm --prefix backend run db:migrate
     npm --prefix backend run db:seed
     ```
4. **Deploy Frontend on Netlify (`frontend/netlify.toml`):**
   - Connect repo on Netlify (reads `frontend/netlify.toml`, Node 22 + `@netlify/plugin-nextjs`).
   - Set `BACKEND_URL` to the Render service URL (e.g., `https://royal-infra-crm-backend.onrender.com`).
   - Trigger deploy.
5. **Render Free Tier Sleep Behaviour & Keep-Alive:**
   - Render free web services spin down after 15 minutes of inactivity; the first request after sleep takes ~30–50 seconds.
   - **Optional keep-alive (zero cost):** Configure a free monitor (e.g., UptimeRobot or GitHub Actions schedule) to `GET https://<backend>.onrender.com/api/health` every 10 minutes during demo/business hours.

---

## Path B: Self-Hosted VPS with Docker Compose

1. Install Docker Engine and Docker Compose v2 on the VPS.
2. Clone the repository and export production secrets (or place them in an untracked `.env` next to `docker-compose.yml`):
   ```bash
   export POSTGRES_PASSWORD="<strong-db-password>"
   export BETTER_AUTH_SECRET="<32+-char-random-secret>"
   export FRONTEND_URL="https://crm.royalinfra.example"
   export BETTER_AUTH_URL="https://crm.royalinfra.example"
   export DEMO_MODE="false"
   ```
3. Build and start PostgreSQL 18, Backend (runs `node dist/scripts/migrate.js` automatically before listening), and Frontend:
   ```bash
   docker compose up -d --build
   ```
4. Optionally seed demo data (only if `DEMO_MODE=true`):
   ```bash
   docker compose exec backend node dist/src/db/seed/index.js
   ```
5. Put Caddy or Nginx in front of port `3000` for TLS termination (`FRONTEND_URL` / `BETTER_AUTH_URL` set to `https://...`).

---

## Smoke-Test Checklist

1. `GET https://<backend>/api/ready` returns `200 {"status":"ok","database":"connected"}`.
2. `GET https://<frontend>/api/config` (proxied through Next.js) returns `200` with expected `demoMode`.
3. Visiting `https://<frontend>/dashboard` unauthenticated redirects to `/login`.
4. Signing in sets a `HttpOnly` session cookie on the frontend domain; refreshing `/dashboard` stays signed in.
5. Signing in as `agent` and calling `/api/leads` returns `phone: null`, `email: null`, `maskedPhone` present.
6. Calling `https://<backend>/api/leads` without cookies returns `401`; calling with `Origin: https://evil.example` returns `403`.

## Rollback Steps

1. **Netlify Frontend:** In Netlify **Deploys**, click **Publish deploy** on the previous green deploy.
2. **Render Backend:** In Render **Events**, click **Rollback to previous deploy** (because `audit_logs` and schema migrations are forward-only, keep migrations backward-compatible).
3. **Docker Compose VPS:** Check out the prior Git commit (`git checkout <prev-sha>`) and run `docker compose up -d --build`.

---

## Switching WhatsApp Cloud API to Live Mode

By default `WHATSAPP_MODE="simulated"` runs without outbound network calls so local development and demos are free and deterministic. To enable live Meta WhatsApp Cloud API:

1. **Expose the backend webhook endpoint over HTTPS:**
   - Meta webhooks must target your backend URL directly (`${BACKEND_PUBLIC_URL}/api/webhooks/whatsapp`), never the Netlify frontend proxy.
2. **Set required environment variables in `backend/.env` (or Render/VPS env):**
   - `WHATSAPP_MODE="live"`
   - `WHATSAPP_PHONE_NUMBER_ID="<Meta Phone Number ID>"`
   - `WHATSAPP_ACCESS_TOKEN="<System User Permanent Token>"`
   - `WHATSAPP_VERIFY_TOKEN="<Random verification string matching Meta App Dashboard>"`
   - `META_APP_SECRET="<Meta App Secret for X-Hub-Signature-256 verification>"`
   - `META_GRAPH_VERSION="v27.0"`
   - `WHATSAPP_ALLOWLIST="+9198XXXXXXXX,+9199YYYYYYYY"` (comma-separated E.164 phone numbers, `wa_id`s, or BSUIDs; leave restricted to your test numbers during sandbox verification)
3. **Verify webhook handshake in Meta App Dashboard:**
   - Callback URL: `https://<backend-host>/api/webhooks/whatsapp`
   - Verify token: matches `WHATSAPP_VERIFY_TOKEN`
   - Subscribe to the `messages` webhook field.
4. **Seeded Data Safety:**
   - Synthetic seeded leads (`is_demo_seed=true`) are unconditionally blocked from live Graph API sends with `DEMO_CONTACT_LIVE_BLOCKED` (`403`). Only real inbound/captured leads (`is_demo_seed=false`) whose phone/`wa_id`/`bsuid` appears in `WHATSAPP_ALLOWLIST` can receive live messages when `WHATSAPP_MODE=live`.

