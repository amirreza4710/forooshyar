# Forooshyar Plus domain reference

## Application surfaces

- Live pilot: `https://forooshyar.gerdoo.app`
- GitHub Pages demo: `https://amirreza4710.github.io/forooshyar/` (mock/demo data; never treat it as production evidence)
- Repository: `https://github.com/Amirreza4710/forooshyar`
- Frontend: `artifacts/nadraan/`
- API: `artifacts/api-server/`
- Database/schema: `lib/db/`
- API contract: `lib/api-spec/openapi.yaml`

## Frontend route map

- `/` and `/dashboard`: operations dashboard and morning briefing
- `/new-order`, `/new-order/cart`, `/new-order/customer`, `/new-order/review`: guided order capture
- `/orders`, `/orders/:id/invoice`: order list, detail, and print view
- `/visits`: field visits
- `/customers`: customer lifecycle and credit context
- `/products`: product catalog, pricing, stock
- `/collections`: cash/cheque/credit collections and settlement
- `/deliveries`: loading, delivery, proof/signature, and returns workflows
- `/targets`: sales targets and pacing
- `/commissions`: commission summaries
- `/reports`: sales, visits, and performance analysis; CSV export is supported
- `/alerts`: low stock, dormant customers, visit inactivity, credit risk, and cheque risk
- `/users`, `/branding`, `/profile`: administration, organization presentation/settings, and personal profile
- `/hydra`: privileged decision console; admin-gated
- `/dev-admin`: restricted technical admin surface; do not expose it as a normal user route

## Role hierarchy and practical access

The canonical role normalization is in `artifacts/nadraan/src/lib/permissions.ts` and server role middleware. Role levels run from 1 (highest) to 6 (lowest):

1. `مدیر عامل` (CEO): full application access.
2. `مدیر فروش` (Sales Director): sales, catalog, users, customers, visits, targets, collections, reports, deliveries.
3. `سرپرست فروش` (Sales Supervisor): team/region oversight, orders, visits, targets, collections, commissions, reports; no user administration.
4. `حسابدار / مدیر مالی` (Financial Officer): collections, commissions, reports, orders, customers; financial oversight.
4. `انباردار` (Warehouse Manager): products, inventory, orders, deliveries.
5. `ویزیتور / نماینده فروش` (Field Sales Rep): visits, rapid orders, assigned customers/products, own targets/commissions/collections.
6. `موزع / راننده` (Delivery Driver): deliveries, orders, collections, proof of delivery.

Legacy aliases include `admin` → CEO, `manager` → Sales Director, `سرپرست` → Sales Supervisor, `حسابدار` → Financial Officer, `نماینده فروش`/`ویزیتور`/`بازاریاب` → Field Sales Rep, and `موزع`/`راننده` → Driver.

Server authorization is authoritative. Notable capability guards:

- Product management: admin or warehouse.
- Customer credit management: supervisor/admin or financial officer.
- Customer deletion: supervisor/admin; use soft-delete.
- Any-order management: supervisor/admin, financial officer, or warehouse.
- Target management: supervisor/admin.
- Delivery management: supervisor/admin or warehouse.
- Collection management: supervisor/admin or financial officer.
- Sales reports: management/financial roles; driver and warehouse must receive `403` to prevent financial leakage.
- Performance reports: field reps see only their own performance; elevated roles may see broader scopes.

## API capability groups

The Express API is mounted under `/api` and uses JWT/session auth plus organization scoping. Main groups are:

- `/auth/*`: login, current user, organizations, organization switch, refresh, logout, password change.
- `/users/*`: privileged user administration.
- `/settings/*`: organization identity, currency, document-code prefixes, and operational settings.
- `/customers/*`: list, create, update, soft-delete, credit context.
- `/products/*`: list, create, update, soft-delete, stock/catalog data.
- `/orders/*`: create, list, detail, update status, cancellation/returns as supported by the current contract.
- `/visits/*`: visit planning/start/complete, notes, outcomes, and order linkage.
- `/collections/*`: list, summary, create, update settlement/cheque state, delete with balance synchronization.
- `/deliveries/*`: assignment, loading, delivery confirmation, signatures, and returns.
- `/targets/*`: target creation, progress, and pacing.
- `/commissions/*`: summaries based on the current commission rules and cleared collections.
- `/reports/sales`, `/reports/visits`, `/reports/performance`: role-filtered reports with optional zone/date filters and CSV output.
- `/alerts/summary`: computed operational risks.
- `/automation/run`, `/automation/logs`: privileged automation execution/history.
- `/hydra/*`: privileged intent, receipt, health, and human-escalation endpoints.
- `/audit-logs`: restricted append-only audit review.

Use `lib/api-spec/openapi.yaml` as the exact request/response source; do not infer or handwrite schemas from this summary.

## Operational alert meanings

Current alert logic includes low/empty stock, dormant customers, inactive or missed field activity, credit-limit proximity/overrun, and bounced-cheque risk. Use alerts for prioritization and follow-up, not as automatic authorization to change an order or customer credit policy.

## Financial and inventory semantics

- Store/display business money as rial integer values; localize presentation separately.
- `CREDIT` and `CHEQUE` are deferred-payment methods and contribute to customer debt. `CASH` and `CARD` do not.
- Order creation must atomically lock/check stock and customer credit eligibility.
- Collection creation/update/delete must atomically recalculate the customer balance.
- Returns reduce effective order value and may restock depending on the recorded return item; never double-subtract returns in reports.
- Order/print records may show a registered order rather than a final tax invoice; keep that distinction explicit.

## Canonical development commands

```bash
pnpm install
pnpm --filter @workspace/api-spec codegen
pnpm run typecheck
pnpm run build
pnpm run test
```

API integration tests require PostgreSQL and `DATABASE_URL`; server tests should not be run in parallel against the same shared database. Required secrets include `SESSION_SECRET`; never commit `.env` files.
