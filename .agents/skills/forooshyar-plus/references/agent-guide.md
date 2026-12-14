# Forooshyar Plus agent guide

## Purpose and product boundary

Forooshyar Plus / فروشیار پلاس is a Persian, right-to-left sales-and-distribution operating platform. It supports the controlled loop from field visit to customer order, delivery, collection, management reporting, and operational follow-up.

The current market position is a Sales & Distribution Operating Platform. The repository describes a broader Domain-Driven Business Operating Platform vision, but that vision does not authorize expanding the current MVP. Billing engines, subscription automation, partner portals, automated payouts, marketplace features, microservices migration, and autonomous business agents remain outside the current product boundary unless an accepted decision explicitly changes it.

## Sources and precedence

Use the source that matches the task:

| Task | First source | Supporting source |
|---|---|---|
| Live behavior | `https://forooshyar.gerdoo.app` | runtime responses and audit evidence |
| Demo behavior | `https://amirreza4710.github.io/forooshyar/` | treat all data as mock/demo data |
| API shape | `lib/api-spec/openapi.yaml` | generated Zod and React Query clients |
| Current implementation | `artifacts/api-server/`, `artifacts/nadraan/`, `lib/db/` | tests and type checks |
| Product scope | `docs/02_Business/Business-Constitution-v1.0.md`, `docs/00_Project/Master-Specification-v2.0.md` | PRD and accepted ADRs |
| Current project state | `PROJECT_STATE.md` | `README.md` and `docs/09_Development/AGENT_HANDOFF.md` |
| Agent and change rules | `AGENTS.md` | repository CI and ownership rules |

When sources disagree, prefer business constitution and accepted ADRs for business decisions, the OpenAPI contract for transport shape, the server for authorization and validation, and runtime evidence for deployment claims. Record unresolved conflicts instead of silently choosing a convenient interpretation.

## Operating context

Before acting, resolve these fields:

| Field | Required question |
|---|---|
| Tenant | Which organization is active? |
| Actor | Which authenticated user is acting? |
| Role | Which normalized role does the actor hold? |
| Object | Which customer, product, visit, order, collection, target, or delivery is affected? |
| Intent | Is the request read-only, a reversible mutation, or a high-impact mutation? |
| Evidence | Is the data live, demo, repository-derived, or synthetic? |

Do not infer a live tenant, role, credit limit, stock level, or approval from a screenshot or user assertion when the operation would mutate business data. Verify through the authenticated application and server response.

## Core operating workflows

### Morning operations briefing

Read the dashboard summary or morning briefing, then group work by risk and actionability. Prioritize overdue or bounced collections, stock below minimum, missed or incomplete visits, credit-risk customers, dormant customers, and target pacing. Keep the output tied to entity IDs/codes where available. State which actions are recommendations and which require human approval. Do not create orders, alter credit, restock products, or change targets from a briefing alone.

### Field visit to order

Start or retrieve the visit for the authenticated representative and active organization. Confirm the customer is active and belongs to the accessible scope. Load active products and current stock. Build the order draft with product ID, quantity, price, payment method, and visit linkage. Before submission, validate quantities, stock, customer credit, deferred-payment conditions, and allowed order status. Submit through the generated client. After the server response, report the order code, status, total, payment method, customer, and linked visit. Continue with delivery and collection only when those workflows are authorized.

For `CREDIT` or `CHEQUE`, the server must lock the customer row and evaluate current debt and credit eligibility inside a transaction. A frontend warning is informative; it never replaces server validation. For `CASH` or `CARD`, do not describe the order as creating deferred customer debt.

### Collection and cheque follow-up

Confirm the collection belongs to the active customer and, when an order ID is supplied, that the order belongs to the same customer and organization. Validate amount and method. Capture cheque number, Sayyad code, due date, and notes when the method requires them. Let the server synchronize the customer balance transactionally. Treat pending, cleared, and bounced states as distinct. A bounced cheque remains an operational and credit-risk signal. Do not manually recompute or overwrite the customer balance outside the ledger workflow.

### Delivery and returns

Use the delivery list and loading sheet to identify assigned work. Confirm the actor has delivery-management authority before assigning, loading, completing, or recording returns. Validate delivered quantities and return quantities against the original order. Never accept a return quantity greater than the shipped/order quantity. Preserve the original order and show the effective adjusted amount separately. Do not promise a legally final invoice when the order has returns or an adjustment.

### Targets, commissions, and reports

Treat target, commission, and report values as server-derived measurements. Preserve their period, region, representative, and role scope. A field representative should receive only their permitted performance scope. Sales reports are restricted from driver and warehouse roles to avoid financial leakage. CSV output should retain UTF-8 and the contract-defined columns. Do not invent commission rates or infer cleared collections from a pending collection.

### Operational alerts

Use alert summaries to prioritize work. Current alert categories include low stock, dormant customers, inactivity or visit risk, credit-limit proximity or overrun, and bounced-cheque risk. An alert is a signal, not an automatic mutation. Link each recommendation to the affected entity and say what a human should verify before acting.

### Organization and user administration

Confirm the active organization before listing or modifying members. Normalize legacy role aliases before authorization decisions. Only authorized administrative roles may create, edit, deactivate, or assign users, and an actor must not manage a higher-level role. Keep passwords and refresh tokens out of logs, responses, audit details, prompts, and reports. Organization branding and settings are tenant-scoped and must be audited when changed.

## Data integrity and security rules

All tenant-table queries require the authenticated organization predicate. Never accept a caller-supplied organization ID as the authority for scope. Use `requireAuth` followed by `requireOrg`, then the relevant `requireRole` guard. A frontend route guard improves UX but is not a security control.

Use soft-delete or deactivation for core records when supported. Historical orders must remain readable after a customer or product is deactivated. Order items should preserve the historical product snapshot. Use closed vocabularies for business statuses. A `404` or `403` must not be bypassed by guessing another tenant or calling an unguarded alternate route.

Store business money as integer rial values. Use repository money helpers and localized formatting for display. Avoid floating-point arithmetic in prices, totals, credit, tax, commissions, and collections. Keep stock changes, customer-balance changes, audit records, and related mutations in the same transaction where the server supports them.

## AI, automation, and Hydra

AI may summarize, draft, classify, compare, suggest, and surface missing evidence. AI must not independently approve a credit exception, pricing change, commission rule, role assignment, destructive deletion, financial settlement, or policy change.

Automation must be idempotent where possible and must expose execution results and logs. A failed automation should identify the workflow, tenant, actor, affected entity, failure category, and retry safety. Do not retry a financial mutation blindly after an unknown timeout.

Hydra is a privileged decision protocol and console. Require its server-side admin gate. Keep debate at the configured maximum of two rounds. Deduplicate repeated intent IDs. Honor quota and fuse behavior. Escalate critical, unresolved, or human-approval intents. Store and report the receipt as an auditable artifact. Never use Hydra to bypass deterministic inventory, credit, permission, tenant, or audit validation.

## API usage rules

The full generated endpoint and schema reference is in `references/api-reference.md`. Use it together with `lib/api-spec/openapi.yaml`.

The API base path is `/api`. Authentication routes establish and refresh the session; protected routes rely on server middleware even though the current OpenAPI file does not declare a global security scheme. Use generated React Query hooks in the frontend and generated Zod types where available. After changing the contract, run:

```bash
pnpm --filter @workspace/api-spec codegen
```

Do not edit generated files manually. Do not create a parallel handwritten client, DTO, schema, or endpoint map.

## Implementation map

The repository is a modular monolith:

| Layer | Location | Agent concern |
|---|---|---|
| Frontend | `artifacts/nadraan/` | React 19, Vite, RTL UI, generated hooks |
| API | `artifacts/api-server/` | Express routes, auth, RBAC, transactions, audit |
| Database | `lib/db/` | Drizzle schema and organization-scoped tables |
| Contract | `lib/api-spec/openapi.yaml` | canonical request/response definitions |
| Generated validation | `lib/api-zod/generated/` | generated Zod validators; never hand-edit |
| Generated client | `lib/api-client-react/generated/` | generated React Query hooks; never hand-edit |
| Verification | `artifacts/*/src/**/*.test.*`, `tests/`, `scripts/` | behavioral, integration, and operational checks |

Important server helpers include authentication and role guards, organization scoping, ledger and credit logic, inventory locking, VAT validation, invoice numbering, audit logging, and notifications. Find the active implementation before relying on a historic note in project state.

## Change workflow

For a code or contract change:

1. Identify the canonical owning document and implementation path.
2. Read the relevant project state, agent rules, business rule, and API/schema definitions.
3. Make the smallest reversible change within the allowed path ownership.
4. Add or update negative authorization and validation tests for sensitive behavior.
5. Regenerate clients after contract changes.
6. Run focused tests, then typecheck and build when possible.
7. Update required status/changelog documents for product-code changes.
8. Report evidence, environment, test commands, and any remaining uncertainty.

Do not commit, push, merge, alter production data, or change protected governance files without explicit authorization. Do not claim a feature is accepted because a generated file exists or a frontend route renders.

## Verification commands

```bash
pnpm install
pnpm run typecheck
pnpm run build
pnpm run test
pnpm --filter @workspace/api-spec codegen
```

Server integration tests require PostgreSQL and a valid `DATABASE_URL`. Use the repository's prescribed non-parallel server test mode when tests share a database. Required runtime secrets include `SESSION_SECRET`; never commit `.env` files or print secrets in test output.

## Response format for agent work

Report in this order:

1. **Context:** tenant, actor, normalized role, environment, and evidence source.
2. **Action or analysis:** what was read, changed, or calculated.
3. **Controls:** authentication, authorization, tenant scope, validation, transaction, and audit checks.
4. **Result:** entity IDs/codes, statuses, totals, and relevant server responses.
5. **Human decision:** approval or review still required.
6. **Evidence:** tests, build, API response, or live observation.
7. **Open risk:** only facts that change the next action.

Keep synthetic, demo, repository, and live evidence clearly separated. Use Persian labels and RTL-safe formatting when the user-facing result is intended for Persian-speaking operators.
