# Public Endpoints & Lead Capture Architecture

RoyalCRM exposes a small, tightly-scoped set of unauthenticated HTTP endpoints for public campaign landing pages (`/lp/[slug]`) and legal notice templates (`/privacy`, `/terms`). Every other `/api/*` endpoint requires an authenticated Better Auth session.

## Exposed Public Endpoints

| Endpoint | Method | Cache Policy | Rate Limit | Body Limit | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/api/public/landing-pages/:slug` | `GET` | `public, max-age=60, s-maxage=60` | Default global | N/A | Serves only published snapshots (`isPublished = true`, `publishedTitle`, `publishedContentJson`). Never serves drafts (`404`). |
| `/api/public/landing-pages/:slug/token` | `POST` | `no-store` | `40 / minute` per IP | Default | Issues an HMAC-SHA256 signed form token bound to `slug` with `iat`, `exp` (2 hours), and `nonce`. |
| `/api/public/landing-pages/:slug/view` | `POST` | `no-store` | `15 / minute` per `(IP, slug)` | Default | Increments `views_count` once per human visit; filters known search/link-preview crawlers by `User-Agent`. |
| `/api/public/landing-pages/:slug/submit` | `POST` | `no-store` | `30 / minute` per IP + **`3 / hour` per HMAC phone** in DB | **10 KB** | Validates token + inputs, checks honeypot, creates unassigned lead or logs `re_enquired`, records versioned consent, and returns an identical generic confirmation payload. |
| `/api/public/legal` | `GET` | `public, max-age=60` | Default global | N/A | Returns template privacy/terms copy and current consent notice version + SHA-256 hash. |
| `/api/demo/client-ip` | `GET` | `no-store` | Default global | N/A | `DEMO_MODE=true` only (`403` in production). Reports resolved `request.ip` and `TRUSTED_PROXY_HOPS` for deployment verification. |

## Proxy Trust & Origin Enforcement

1. **Client IP resolution:** Fastify uses `trustProxy: env.TRUSTED_PROXY_HOPS` (`0` locally; `1` in production behind the Next.js rewrite / platform proxy). When `TRUSTED_PROXY_HOPS=0`, spoofed `X-Forwarded-For` headers are ignored so callers cannot forge rate-limit keys.
2. **Origin / CORS checks:** Foreign browser `Origin` headers on `/api/public/*` requests are blocked with `403 FORBIDDEN_ORIGIN`. Browser submissions flow through Next.js `/api/*` same-origin rewrites while SSR fetches call `${BACKEND_URL}/api/public/...` with `cache: "no-store"`.
3. **Unpublishing latency:** Because `GET /api/public/landing-pages/:slug` allows `max-age=60, s-maxage=60`, CDN or upstream HTTP caches expire unpublished pages within approximately **60 seconds**. The Next.js SSR page fetches with `cache: "no-store"` so unauthenticated SSR renders reflect unpublish status immediately or within CDN cache TTL.

## Anti-Abuse & Privacy Guarantees

- **HMAC Context Separation:** `PUBLIC_FORM_SECRET` is mandatory at startup (no default) and signs tokens, phone rate-limit keys, and consent IP hashes under distinct context prefixes:
  - `royalcrm:public-form-token:v1:`
  - `royalcrm:public-phone-hash:v1:`
  - `royalcrm:public-ip-hash:v1:`
- **Submission Delay & Expiry:** Form tokens expire in 2 hours and require at least 2 seconds between token issue and form submit (`SUBMISSION_TOO_FAST`). If a visitor keeps a tab open past expiry, the client silently fetches a fresh token and retries.
- **Honeypot:** A hidden `website` input causes bots to receive an indistinguishable `{ ok: true }` success response while writing zero database rows.
- **Zero Enumeration:** Submitting an already-registered phone or email triggers `re_enquired` (without changing `stage` or `owner_id`) and returns the exact same generic JSON success payload as a brand-new enquiry.
- **XSS Prevention:** Landing page content is strictly structured JSON (`zod`-validated, 64 KB max, 12 sections max, no HTML tags, links restricted to `https:`, `tel:`, and `https://wa.me/`). `react/no-danger` is enforced as an ESLint error on the frontend.

## Consent Model

Each public consent capture records explicit purposes without ambiguous defaults:

1. **`enquiry_contact` (required checkbox, unticked by default):** Required to submit. Allows advisors to reply to the visitor's enquiry via phone, SMS, email, or WhatsApp.
2. **`marketing_updates` (optional WhatsApp updates checkbox, unticked by default):** Written **only** when the user explicitly ticks the box. If left unticked, **no `marketing_updates` record is created**.
3. **Auditability:** Every consent row stores `noticeVersion`, `noticeText`, `noticeHash` (SHA-256), `pageSlug`, `ipHmac`, truncated `userAgent` (200 chars), and `consentedAt`. Outbound marketing features check `purpose = 'marketing_updates' AND status = 'granted'`, while legacy CSV imports remain `legacy_unverified`.
