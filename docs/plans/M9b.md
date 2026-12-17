# M9b Implementation Plan

## Objective

Complete M9b: replace the `/settings` placeholder with the Settings workspace
and server-authorized settings APIs. M9b starts after M9a and does not implement
M10 Demo Control, search, PWA, or Phase 2 preview.

## M9a Open-Item Gate

Before M9b implementation begins, the following M9a items listed in
`docs/m9a-evidence.md` are MISSING and must be treated as blockers for shared
user/team and security behavior:

- Revoked-session 401 test
- Deactivated-user 401 test
- Session API token-shape test
- Last-Owner/self-lockout protections in M9a offboarding and deactivation
- Offboarding idempotency test
- Forced mid-failure atomicity test
- Agent-resigns Playwright scenario
- Mutating-test proof against `DATABASE_URL_TEST`
- Consent revoke integration test
- Policy mutation test
- Lead-view deduplication test
- Failed-login and security-alert tests
- Anonymisation canary test and audit PII scan

Additional M9a open items are not direct M9b prerequisites but remain open:

- Data-request lifecycle/export tests
- Audit-export test
- Every-public-table seed count
- Booking/payment anonymisation retention test
- Full remaining-table anonymisation coverage

**M9b wait recommendation:** M9b should wait before implementation until the
race-safe last-Owner check and open-resource deactivation/offboarding behavior
are implemented and tested in M9a/M9b shared code. The reason is that M9b team
role changes change the same users, sessions, owner count and assigned work
protected by M9a. M9b should not proceed while those protections are absent.
Once the shared lock and deactivation rules are proven, M9b can proceed even
while lower-priority evidence gaps remain, but they must stay visible as open
items rather than being claimed passed.

## Revised Scope

The editable and read-only sections are explicit:

### Editable

- Team and roles
- Message templates
- Assignment and SLA
- Public capture and branding

### Read-only

- Pipeline and sources
- Inventory, booking and units

The read-only sections may display current values and last-change metadata.
They must not expose update or delete controls in M9b.

## Sources

- `AGENTS.md`
- `PROJECT_SPEC.md` section 7.12
- `docs/architecture.md`
- `docs/status.md`
- Existing M9a Security Centre and M0-M9a implementation

## Authorization

- `owner_admin`: full access to every M9b section.
- `manager`: read/write access only to:
  - pipeline sources and lost reasons
  - message templates
  - assignment and SLA
  - public capture and branding
- `manager`: read-only where the UI needs it for sections owned by Owner.
- `agent` and `marketing`: backend 403 for every M9b settings endpoint and
  frontend `<AccessRestricted />`.
- Server enforcement is authoritative. Frontend role checks are presentation
  only.
- No settings endpoint accepts arbitrary JSON keys. Every section has a
  dedicated Zod patch schema and key allow-list.

## Data Model and Storage

Reuse the existing `settings` key/value table only for known organization
settings keys. Use dedicated tables or focused migrations only when a setting
needs a first-class list, such as lead sources or lost reasons.

Planned keys, where existing keys apply:

- `sla_untouched_minutes`
- `working_hours_ist`
- `advisor_routing_profiles`
- `round_robin_cursor`
- `booking_number_prefix`
- `max_discount_bps_manager`
- `default_hold_hours`
- `max_hold_hours`
- `max_agent_holds`
- `payment_schedule_templates`
- `default_area_unit`
- `public_whatsapp_number`
- `public_consent_notice`
- `booking_ack_terms`
- organization branding fields

New M9b keys must be registered in a section allow-list before use.

## Backend Modules

Create `backend/src/modules/settings/` with focused:

- `routes.ts`
- `controller.ts`
- `service.ts`
- `repository.ts`
- `schemas.ts`
- `serializers.ts`
- `index.ts`

Keep existing automations, inbox templates, booking, inventory, and lead modules
as the consumers of settings. Do not create a second runtime settings format.

### Consolidated API

Read and update APIs should be section-specific to make authorization and
validation explicit:

- `GET /api/settings/team-roles`
- `PATCH /api/settings/team-roles/:userId`
- `GET /api/settings/pipeline`
- `PATCH /api/settings/pipeline/sources`
- `PATCH /api/settings/pipeline/lost-reasons`
- `GET /api/settings/templates`
- Template CRUD via the existing `/api/inbox/templates` routes or a typed
  Settings wrapper that reuses the same repository/service
- `GET /api/settings/assignment-sla`
- `PATCH /api/settings/assignment-sla`
- `POST /api/settings/assignment-sla/preview`
- `GET /api/settings/inventory-booking`
- `PATCH /api/settings/inventory-booking`
- `GET /api/settings/public-branding`
- `PATCH /api/settings/public-branding`

Alternative names may be used only if the OpenAPI contract remains one section
per Zod schema and no arbitrary key updates are exposed.

## Section 1: Team and Roles

Owner-only.

- List organization users with ID, name, email, role, active state, team, and
  last-change metadata.
- Do not add an invite endpoint or a demo HTTP user-create endpoint.
- User creation remains script-backed.
- Owner can change role and activate/deactivate existing users.
- Reject unknown roles.
- Reject changing the caller role if it would self-lockout.
- Reject deactivation or demotion of the last Owner.
- Role changes revoke that user's sessions immediately.
- Deactivation also revokes the user's sessions.
- Reassignment is handled separately and is not silently performed by role
  change.
- Audit each change with old role/state, new role/state, and actor.
- Add `role_changed` and `user_deactivated` AuditAction values if not already
  present.

### Race-safe last-Owner protection

- Every owner-count check and owner demotion/deactivation executes inside the
  same database transaction.
- Lock active Owner rows with `SELECT ... FOR UPDATE`, or use one organization
  advisory lock, before counting or changing Owners.
- The lock must cover both M9b role changes and M9a offboarding/deactivation.
- Verify that parallel demotions/deactivations leave at least one active Owner.
  The test creates two Owners, then runs two concurrent mutations and asserts
  the second/losing mutation returns a conflict and one active Owner remains.
- Reuse the same lock in M9a `offboard-agent`, M9a revoke/deactivate paths and
  M9b role patch paths.

### Open-resource guard

- Refuse deactivation.
- Refuse changing a user from `agent` to `marketing`.
- Return a clear 409 or 400 result stating which live assignments exist.
- Block if the user owns:
  - open leads
  - open tasks
  - open conversations
  - active inventory holds
  - future scheduled visits
- The response must point the operator to the M9a offboarding flow:
  `POST /api/security/offboard-agent`.
- A role change or deactivation must not silently reassign the resources.

### Promotion to Owner

- Promotion to `owner_admin` requires:
  - a non-empty reason
  - typed confirmation text
  - audit old/new role and actor
- Promotion revokes every session belonging to the promoted target.
- The typed-confirmation value must be validated server-side; the frontend
  cannot be the only confirmation.

### M9b session and role transaction

- Validate target, replacement, resource guards and Owner lock in one transaction.
- Revoke target sessions in the same transaction.
- Audit all role/deactivation changes only after the transaction commits.

## Section 2: Pipeline and Sources

Manager and Owner may edit.

- Pipeline stages remain fixed for M9b:
  `new`, `contacted`, `qualified`, `visit_scheduled`, `visited`,
  `negotiation`, `booked`, `lost`.
- Pipeline stages are view-only, not editable.
- Manage lead source labels and lost-reason labels.
- Operations: add, rename, archive.
- Never delete or fully remove a source/reason that is referenced by leads,
  campaigns, or reports.
- Rename only changes the display label; past records retain their stable
  source/reason key or historical label.
- Unknown keys and archived selections are rejected by Zod/service validation.
- Add dedicated Drizzle rows only if needed for stable list identity. Do not
  store this as arbitrary settings JSON.
- Every source/reason change is audited with old/new values and actor.

### M9b read-only rule

M9b exposes pipeline stages, lead sources and lost reasons as a read-only
view only:

- Fixed stage list is displayed.
- Current source values and lost reasons are displayed.
- No add, rename, archive or edit control is rendered.
- No settings mutation endpoint is exposed for Section 2 in M9b.
- Past source/reason values remain unchanged.

## Section 3: Message Templates

Owner and Manager may edit.

- Reuse `messageTemplates` and existing
  `backend/src/modules/inbox/templates.repository.ts` functions.
- Keep existing EN/KN/HI support but make Kannada/native-review behavior visible.
- Add a rendered preview mode in the Settings UI.
- Variables are validated against the template body and an allow-list.
- Show RERA footer behavior:
  - RERA-required marketing templates
  - automatic RERA footer for RERA-registered projects
  - blocked state for a registered project missing RERA number
- Display "needs native-speaker review" for Kannada and preview it without
  claiming professional translation review.
- Audit template create/update/archive/delete using existing or new audit
  actions.

### Template immutability and versioning

- A template that has ever been sent is immutable.
- Editing a sent template creates a new version rather than mutating its
  sent record.
- The sent/outbound record keeps its historical template ID/content snapshot.
- Category changes require `owner_admin`; Manager may edit language, name,
  body, variables and RERA/native-review flags where allowed.
- Variables must match a server allow-list and must match placeholders in the
  body.
- Body plain-text only and maximum 1,024 characters.
- Name maximum 120 characters.
- Label/name/count caps will be documented in Zod and repository validation.

### Template sent-proof

Use existing message/template references to determine `hasBeenSent`. If a sent
message exists for the template, block PATCH and create a new version record.
Tests must prove the historical sent template remains unchanged.

## Section 4: Assignment and SLA

Owner and Manager may edit.

- Assignment strategy from the existing supported strategies:
  round robin, by project/language, least loaded, or existing composite
  strategy. Unknown strategies are rejected.
- Working hours use fixed IANA timezone `Asia/Kolkata`.
- Working-hours Zod validation:
  valid HH:MM times
  end after start
  ISO weekday list 1-7
  at least one day
- SLA minutes: integer from 1 through 1440.
- Reuse existing `sla_untouched_minutes` and `working_hours_ist` keys.
- Assignment strategy uses existing `advisor_routing_profiles` and
  `round_robin_cursor` settings.
- Add `POST /api/settings/assignment-sla/preview` with a lead/sample ID or
  form parameters and return the candidate advisor, strategy, reason, and
  whether the sample is inside working hours.
- The preview must be read-only: it must not advance the round-robin cursor or
  modify any lead.
- Audit old and new assignment/SLA values.

## Section 5: Inventory, Booking and Units

Owner-only.

- Booking number prefix:
  uppercase-safe 2-10 character allow-list
  no whitespace or formula-danger characters
- Manager discount cap:
  integer basis points
  enforce on every booking mutation, not only the Settings UI
- Hold policy:
  default 48h by default
  max 168h
  max 3 active holds per agent
  reject default > max or invalid limits
- Payment schedule templates:
  each milestone name, percent basis points, and offset days
  exact sum of 10,000 basis points
  unique positive offset/order rules
  no negative or NaN values
- Default area unit:
  `sqft`, `sqyd`, `sqm`, `guntha`, `cent`, `acre`
- Reuse `getOrgBookingSettings()`, `getOrgHoldSettings()`,
  `buildMilestonesFromTemplate()`, and existing unit helpers.
- Store schedule templates under `payment_schedule_templates`.
- Server-side discount cap must constrain Manager creates/updates in booking
  service.
- Server-side hold limits must constrain hold creation and extension.
- Preserve `RIR`/existing fallback behavior until settings are changed.
- Existing booking records and documents retain historical values. Settings
  changes do not rewrite past records.
- Money/policy changes require the frontend confirmation dialog and server audit
  metadata with old/new values.

### M9b read-only rule

M9b exposes current inventory, booking and unit values as a read-only view only:

- Booking prefix
- Manager discount cap
- Hold defaults and limits
- Payment schedule templates
- Default area unit

No edit/update control is rendered and no M9b mutation endpoint is exposed for
this section.

### Hard bounds to enforce if future writes are enabled

- Manager discount cap: integer 0-1,000 basis points.
- Hold default: 24-720 hours and never above max hold hours.
- Hold max: 24-720 hours.
- Agent hold limit: integer 1-10.
- Payment milestones: maximum 8.
- Milestone offsets: integer 0-365 days.
- Payment milestone percentage sum: exactly 10,000 basis points.
- Booking prefix: server allow-list/format. The prefix must contain only
  uppercase A-Z/0-9 and separators approved by the allow-list. It must be
  2-10 characters and cannot be formula-dangerous.
- Labels: length bounded and case-insensitive uniqueness enforced.
- Source/reason list count: a server-enforced maximum, with case-insensitive
  uniqueness for active labels.

### Booking prefix invariant

- Prefix changes must allocate a new booking number without collisions.
- Existing booking numbers remain unchanged.
- Existing sequence rows and fiscal-year sequences remain valid.
- Tests insert/allocate two bookings after a prefix change and prove:
  - no duplicate booking number
  - existing booking numbers and documents are unchanged

### Booking snapshot decision

M9b recommends and implements snapshot fields for:

- company display name
- RERA line
- booking acknowledgement terms version
- schedule/terms policy version where cost-sheet generation depends on it

Snapshots must be recorded at booking creation and retained in the immutable
booking/document data used for PDF regeneration.

If snapshot fields cannot be implemented without a migration in M9b, the
limitation must be recorded prominently in `docs/status.md`, including that
future branding, RERA or terms changes may affect regenerated PDFs.

## Section 6: Public Capture and Branding

Owner and Manager may edit.

- Public WhatsApp number:
  strict E.164 validation
  no arbitrary links or raw HTML
- Consent notice text:
  trim, length-bounded
  plain text only
  changing it increments notice version
  store a SHA-256 notice hash
  show the old record as historical and do not alter past consent records
- Company display name:
  organization name
  bounded plain text
- Fixed brand palette:
  server allow-list of a small set of existing color values
  no free-form CSS/hex value
- Reuse `public_whatsapp_number` and `public_consent_notice` keys.
- Update organization display name/brand color fields transactionally.
- Audit old and new values.

### Consent notice audit and versioning

- A consent notice change increments the notice version.
- Store the old notice record for past evidence.
- Audit only:
  - new notice version
  - SHA-256 hash
  - actor
  - timestamp
- Never store or audit the full consent notice text in `audit_logs`.
- Never rewrite past `consent_records` rows.

## Audit and "Last Changed By"

Every successful settings mutation inserts audit log records containing:

- actor user ID and role
- section/key
- old value
- new value
- reason, when destructive or policy-sensitive
- target ID, if a user/template/source/reason

Never put phone numbers, consent text, or other PII in `audit_logs.metadata`.
Use IDs and allow-listed hashes/text metadata only.

Each section response includes or derives:

- `lastChangedAt`
- `lastChangedById`
- `lastChangedByName`

The frontend shows a "Last changed by ..." line for every section.

## Mutating-Request Version and Reason Contract

Every mutating settings request must include:

- `sectionVersion`, taken from the section's `updated_at`
- `reason` for policy-sensitive, role, template, or branding changes

A stale `sectionVersion` returns HTTP 409 and does not write.

Tests prove:

- stale version rejected
- current version accepted
- reason is required by server Zod schema where applicable
- two concurrent writes cannot both succeed without revalidation

## Zod Policy

Each section has an independent Zod schema:

- `TeamRolePatchSchema`
- `PipelineSourcesPatchSchema`
- `LostReasonsPatchSchema`
- `MessageTemplateCreateSchema` / `MessageTemplateUpdateSchema`
- `AssignmentSlaPatchSchema`
- `InventoryBookingPatchSchema`
- `PublicBrandingPatchSchema`

Use `.strict()` so unknown keys are rejected. No settings route uses
`z.record(z.string(), z.unknown())` for mutable settings.

Every mutation route must also validate:

- section version
- reason where policy-sensitive
- cross-field bounds
- no unknown keys

## Confirmation and Invalid-Value Rules

Server-side confirmation is required for:

- role deactivation or role change
- manager discount cap changes
- hold limit changes
- booking number prefix changes
- payment schedule template changes
- default unit changes
- public consent notice changes
- any value that weakens a policy

Frontend confirmation dialogs show the exact old/new values and a required reason
for policy-sensitive changes.

## Frontend Settings Workspace

Replace `frontend/src/app/(crm)/settings/page.tsx` with a Server Component that
checks the session and role.

Create `frontend/src/features/settings/` with:

- a tabbed workspace
- loading skeletons
- empty states
- error states
- inline Zod/form validation
- dirty-state warning
- disable-submit for unchanged or invalid forms
- no dead buttons
- role-aware read-only views
- confirmation dialogs for Owner-only money/policy changes

Required tabs:

1. Team and roles
2. Pipeline and sources
3. Message templates
4. Assignment and SLA
5. Inventory, booking and units
6. Public capture and branding

Agent and Marketing receive `<AccessRestricted />`.

## Existing Modules to Reuse

- Team roster: `backend/src/db/schema/auth.ts`
- Message templates: `backend/src/modules/inbox/templates.repository.ts`
- SLA/working hours: `backend/src/modules/automations/service.ts`
- Assignment: `backend/src/automation/assignment.ts`
- Booking settings: `backend/src/modules/bookings/repository.ts`
- Schedule exact-sum: `backend/src/modules/bookings/pricing-schedule.ts`
- Hold settings/limits: `backend/src/modules/inventory/holds.service.ts`
- Area units: `backend/src/db/schema/enums.ts` and inventory unit helpers
- Public branding/consent: existing organization/settings and landing-page code
- Audit: `backend/src/modules/audit/service.ts`
- Session revoke: M9a security session mechanisms

## Origin and CSRF

- Apply the existing origin checks to every M9b mutating route.
- Reject a foreign `Origin` header even with a valid cookie.
- Tests send a foreign Origin header and expect 403.
- CSRF tokens or existing Better Auth cookie protections remain in force.
- No mutating endpoint is GET-based or relies on frontend role checks alone.

## Migration Plan

If no dedicated source/reason table is required, no schema migration is
needed for that metadata. If stable source/reason identity or archived state
cannot be represented cleanly in existing fields, add a forward-only migration
before editing runtime code.

At minimum, M9b should verify:

- no migration deletes past lead source or lost-reason values
- source/reason in-use checks prevent archive/delete
- existing demo seed settings remain valid
- team role and preferred-unit fields remain compatible

## Testing Plan

### Backend unit/integration

- RBAC for all four roles on every M9b endpoint
- Unknown and invalid Zod keys rejected
- Pipeline fixed stages cannot be edited
- Source/reason add/rename/archive behavior
- In-use source/reason cannot be archived/deleted
- Last Owner and self-protection
- Role change revokes sessions
- Deactivation revokes sessions
- Template EN/KN preview and RERA rules
- Kannada native-review display
- Assignment strategy/working-hours/SLA validation
- Assignment preview does not advance round-robin cursor
- Booking prefix validation
- Manager discount cap takes effect in booking creation
- Hold default/max/agent limits take effect in hold creation
- Payment schedule exact-sum rule
- Default area unit is returned and consumed consistently
- Consent notice text changes bump the notice version and hash
- Public WhatsApp number E.164 validation
- Fixed brand palette allow-list
- Last-changed-by metadata
- Old/new value audit entries
- Settings changes do not rewrite past records
- Parallel Owner demotion/deactivation leaves at least one active Owner
- Deactivation of users with open resources is refused and points to offboarding
- Agent-to-Marketing changes are refused while resources remain open
- Promotion to Owner requires reason and typed confirmation
- Promotion revokes target sessions
- Stale section versions return 409
- Mutations require reasons where policy-sensitive
- Sent templates remain immutable and edits create a new version
- Template category changes require Owner
- Template variables and body limits are validated
- Consent notice audit stores new version/hash only
- Hard bounds reject manager discount, hold, schedule and prefix values
- Booking prefix changes do not duplicate or rewrite existing booking numbers
- Foreign Origin requests receive 403
- Mutating tests execute against `DATABASE_URL_TEST`

### Playwright

- Owner opens `/settings` and edits one item in every permitted section
- Manager opens `/settings` and sees:
  - pipeline edit controls
  - template edit controls
  - assignment/SLA edit controls
  - public branding edit controls
  - Owner-only sections read-only
- Agent and Marketing receive `<AccessRestricted />`
- Dirty-state warning appears and is accurate
- Inline validation blocks invalid values
- Confirmation dialog shows old/new values
- Capture screenshots for Owner and Manager states

## Quality Gates

Before completion:

1. OpenAPI sync
2. `npm run typecheck:all`
3. `npm run lint:all`
4. `npm run test:all`
5. `npm run build:all`
6. Focused M9b Playwright tests
7. Seed twice and verify identical baseline counts
8. Apply migrations to a fresh empty database
9. Verify `git ls-files "*env*"` contains no secrets
10. Verify no mutating test uses `DATABASE_URL` or the demo database

The existing M9a evidence/status open items should be considered before
claiming M9b complete.

## Commit Boundary

Commit only M9b as:

```text
M9b: settings workspace
```

Do not begin M10.
