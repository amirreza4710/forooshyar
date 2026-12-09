# ADR-0001: Shared-Database Multi-Tenancy (Single PostgreSQL + `organization_id`)

- **Status:** Accepted (PR-1, 2026-12-10)
- **Deciders:** مهندس جان (Amirreza Ahmadynezhad)
- **Note on location:** the repo also has `docs/ADR/ADR-NNN.md` files; this record
  lives at `docs/adr/0001-shared-database-multi-tenancy.md` per the PR-1 task
  brief, so the decision is findable from the PR. A later docs pass may move
  it under `docs/ADR/` — content, not location, is authoritative.

## Context

فروشیار پلاس (Forooshyar Plus) started as a single-organization sales /
distribution system for one distributor («پخش مواد غذایی خراسان»). The pilot
now needs to serve more than one distributor from the same deployment, with
strict isolation: no user may ever read or write another organization's
business data. The team is small, the deployment is a single managed
PostgreSQL (Gerdoo, PostgreSQL 16), and speed / lightness of operation is
the top priority.

## Decision

**One shared PostgreSQL database. Every tenant table carries
`organization_id` (FK → `organizations.id`).**

- New tables:
  - `organizations` — `id`, `name` (unique), plus branding columns for PR-2
    (`logo_url`, `address`, `phone`, `economic_id`, `footer_text`,
    `signature_text`, `invoice_prefix`). Columns exist now so PR-2 does not
    re-migrate; no branding UI or print template in PR-1.
  - `user_organizations` — `user_id`, `organization_id`, `role`
    (`manager`/`rep`), `approved_by`, `approved_at`. Unique
    `(user_id, organization_id)`. A membership is active **only after
    approval** (`approved_at IS NOT NULL`).
- `organization_id` added to all tenant tables: `users`, `customers`,
  `products`, `orders`, `visits`, `collections`, `targets`, `deliveries`
  (and `refresh_tokens`, so a refresh token keeps its organization).
  There are no separate `commissions` / `alerts` tables — commissions and
  alerts are computed from orders / collections / targets / products /
  customers / visits / users, so they inherit scoping from their sources.
- Auth: the JWT carries the user's **active** `org_id`.
  `POST /api/auth/switch-org` re-issues the JWT with a new `org_id`, only
  for approved memberships. The frontend has an org switcher (sidebar).
- Enforcement is server-side on **every** query on tenant tables, through a
  shared helper/middleware (`requireOrg` + `orgEq(table, orgId)` in
  `artifacts/api-server/src/lib/org-scope.ts`). Routes do not rely on the
  client to pass an org id.
- **Multi-org membership:** a user may belong to several organizations, but
  only with that organization's CEO/manager approval (`approved_by`).
  Adding a member by an org manager **is** the approval in PR-1 — there is
  no separate invite / pending-approval flow.
- **Base-plan limit: max 2 organizations per user.** Adding / approving a
  3rd membership fails with `403 ORG_PLAN_LIMIT` and a Persian message that
  a higher plan is required. No billing engine is in scope — only the count
  check and the message.
- **Migration / backfill:** `organization_id` is **nullable** so
  `drizzle-kit push` applies cleanly on a database that already has data.
  The seed (run by `docker-entrypoint.mjs`) creates the default org
  «پخش مواد غذایی خراسان» and backfills every `NULL organization_id` into
  it (`UPDATE … SET organization_id = <default> WHERE organization_id IS
  NULL`) — safe on a fresh DB (no-op) and on a DB with data. The
  application layer always sets `organization_id` on new rows. Making the
  column `NOT NULL` is a deliberate follow-up, not part of PR-1.
- **Seed:** a second demo org «پخش مواد غذایی نمونه دوم» with its own small
  data (1 user/manager, 2 customers, 3 products, 1 visit, 1 order,
  1 cleared collection) proves isolation end-to-end. The default-org seed
  (6 reps, 8 customers, 200 products) is unchanged.

## Alternatives considered and rejected

### DB-per-tenant (rejected)
One database per organization. Rejected because:
- It multiplies backup, migration, monitoring and connection-pool cost by
  the number of tenants, for no gain in the risk that matters: splitting
  databases does **not** prevent data loss (a bad deploy / delete can still
  hit one DB), it only multiplies the surface.
- Data-loss risk is handled instead by **managed backups + PITR
  (point-in-time recovery) + per-tenant export** — see Consequences.
- Cross-org reporting, user portability (one user in 2 orgs) and the pilot
  deploy (single small Gerdoo DB) all get harder.

### Schema-per-tenant (rejected)
One Postgres schema per organization, same database. Rejected because:
- Same migration/connection complexity as DB-per-tenant, with weaker
  tooling support in Drizzle and in the existing `docker-entrypoint.mjs`
  (`drizzle-kit push` + seed) flow.
- No benefit over row-level `organization_id` filtering for this scale
  (pilot: a handful of orgs, hundreds of rows per table), and it would make
  the shared `users` table (one user, several orgs) awkward.

### Row-level security (RLS) policies (not adopted in PR-1)
Postgres RLS with `SET app.current_org` would add a second enforcement
layer. Not adopted now: the app-level `orgEq` filter is already enforced
on every query and covered by leak tests; RLS is a possible hardening
follow-up once the connection-pool / `SET LOCAL` story is settled.

## Consequences

- **Isolation is enforced in one place** (`requireOrg` + `orgEq`) and
  proven by leak tests (`src/routes/multi-tenancy.test.ts`): a user of org
  A gets 404 reading org B orders/customers/products/visits by direct ID,
  lists never contain the other org's rows, org switch requires an approved
  membership, and the 2-org plan limit is enforced on both org creation and
  member addition.
- **Data-loss risk** is accepted as an operational concern, not a schema
  concern: managed backups + PITR + per-tenant export. (Per-tenant export
  itself is a follow-up; the schema makes it a simple
  `WHERE organization_id = ?` dump.)
- **Deliberately NOT scoped in PR-1:**
  - `settings` — global singleton (business name, numbering prefixes).
    Per-org settings are a follow-up.
  - `audit_logs` — admin-only cross-org trail, kept global on purpose.
  - `users.organization_id` is only the user's **home** org; membership is
    the source of truth for access. The users list is therefore built from
    the `user_organizations` join, not from `users.organization_id`.
  - The commissions report lists users by home `organization_id` — a rep
    whose home org differs but who is a member here will not appear there.
    Accepted limitation, follow-up.
- **Performance:** one indexed `organization_id` column per tenant table;
  no extra joins on the hot paths (the org filter is an `eq` on an indexed
  FK). The dashboard sales-chart cache key is org-prefixed.
- **Refresh tokens** carry `organization_id`; refresh preserves the org,
  and switch-org rotates the refresh token so the new org sticks.

## References

- User decisions 2026-12-10 (multi-tenancy): shared DB + `organization_id`;
  performance/speed/lightness is the priority; multi-org only with CEO
  approval; base plan max 2 orgs/user.
- PR-1 branch: `feat/multi-tenancy-core`.
