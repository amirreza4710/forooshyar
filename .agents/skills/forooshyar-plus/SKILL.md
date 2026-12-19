---
name: forooshyar-plus
description: Operate, analyze, extend, troubleshoot, and audit the Forooshyar Plus (فروشیار پلاس) sales-and-distribution platform. Use for field sales visits, customers, products, inventory-aware orders, collections, deliveries, targets, commissions, reports, operational alerts, tenant isolation, RBAC, audit logs, security reviews, repository audits, and the Forooshyar repository/demo.
---

# Forooshyar Plus

Use this skill as the domain and execution guide for the Forooshyar Plus / فروشیار پلاس application: a Persian, RTL sales-and-distribution operating platform for field-sales organizations.

## Start with the right source

- For live product behavior, use the public demo: `https://forooshyar.gerdoo.app`.
- For the GitHub Pages demo, use `https://amirreza4710.github.io/forooshyar/` and treat it as demo data only.
- For implementation work, use the repository at `https://github.com/Amirreza4710/forooshyar`.
- In the repository, read `PROJECT_STATE.md`, `AGENTS.md`, `README.md`, `docs/09_Development/AGENT_HANDOFF.md`, any root `AGENT_HANDOFF.md`, and the relevant canonical document before changing code, business behavior, or issuing audit findings.
- Treat the current product position as a Sales & Distribution Operating Platform. Do not expand the MVP into billing, subscriptions, partner portals, marketplace features, microservices, or autonomous agents without an explicit approved decision.

Read `references/agent-guide.md` for the complete operating, security, development, and response workflow.
Read `references/domain-reference.md` for the concise role matrix, route map, and business invariants.
Read `references/api-reference.md` for the generated endpoint and schema reference; use `lib/api-spec/openapi.yaml` as the final contract if they differ.
Read `references/audit-guide.md` before any repository, security, quality, compliance, or agent-coordination audit.

## Execute the operational workflow

1. Identify the organization (tenant), actor, role, requested operation, and affected business object.
2. Confirm authentication and active organization membership before reading or writing tenant data.
3. Normalize the user role and check server-side authorization; frontend visibility is not a security boundary.
4. For field work, follow the loop: visit → customer context → product/stock selection → order draft → customer/credit validation → order submission → status/delivery follow-up → collection if applicable.
5. For management work, start from the dashboard, then inspect alerts, targets, reports, collections, commissions, or audit history as appropriate.
6. Preserve historical records. Prefer soft-delete/deactivation for customers, products, and users; do not rewrite historical order snapshots.
7. Record sensitive mutations through the existing audit path and explain any human approval required.
8. Report outcomes with entity IDs/codes, organization, actor role, validation results, and unresolved risks.

## Enforce non-negotiable business rules

- Scope every tenant-table read and write to the organization from the authenticated session/JWT. Never trust `organizationId` from request body or query parameters.
- Use the generated API client/hooks and the OpenAPI contract. Do not add ad-hoc frontend `fetch` calls or parallel handwritten DTOs.
- Treat money as integer rial amounts and use the application money helpers. Do not use floating-point arithmetic for balances, prices, credit, tax, commissions, or collections.
- Validate customer and product activity before creating an order. Validate stock atomically and prevent overselling.
- For deferred payment (`CREDIT` or `CHEQUE`), lock the customer row and enforce credit eligibility inside a database transaction. `CASH` and `CARD` do not create deferred debt.
- Keep collection updates and customer-balance synchronization transactional. A bounced cheque must remain visible as a risk signal.
- Keep order status values closed and controlled; never invent free-form business-critical statuses.
- Preserve order history when a customer/product is later deactivated. Do not make old orders depend on mutable current names/prices.
- Use `logAudit` in the same transaction for sensitive operations. Never put passwords, tokens, or secrets in logs or audit details.
- Use the server RBAC middleware (`requireAuth`, `requireOrg`, `requireRole`) for access control. Mirror permissions in the frontend only for UX.
- Keep the UI RTL and Persian-friendly; retain localized dates/numbers and clear Persian error states.
- Treat the invoice/print view as a record of the registered order, not automatically as a legally final financial invoice. If returns/adjustments exist, show the adjusted state and do not imply an unadjusted final invoice.

## Handle AI and automation conservatively

AI may summarize, classify, draft, suggest, and surface risks. It must not autonomously approve pricing, commissions, permissions, credit exceptions, destructive data actions, or other business-critical decisions. Keep a human approval path for high-risk actions.

For the Hydra decision console, require the privileged admin gate, keep the maximum debate at two rounds, deduplicate repeated intent IDs, honor quota/fuse behavior, and escalate unresolved or critical decisions to a human. Treat a Hydra receipt as an auditable decision artifact, not as permission to bypass deterministic validation.

## Audit mode

When auditing, operate read-only by default. Do not change code, tests, governance files, production data, or repository history; do not commit, push, merge, or create a PR unless the user explicitly changes the assignment.

Use a defined audit scope, inspect the actual branch or commit, read the repository governance documents first, trace the real execution path, and search existing Issues, PRs, and commits to prevent duplicate findings. Report only reproducible, actionable issues with file paths, line ranges, evidence, impact, severity, and a minimal remediation proposal. Write all audit communication in Persian and keep secrets out of findings and logs. Follow `references/audit-guide.md` for the complete workflow and Issue template.

## Development and verification

- Preserve the repository's modular-monolith architecture: React/Vite frontend, Express API, PostgreSQL/Drizzle, OpenAPI → Zod/React Query code generation.
- Use `pnpm` only. Never use npm/yarn or edit generated client files by hand.
- After API-contract changes, regenerate with `pnpm --filter @workspace/api-spec codegen`.
- Before delivery, run the smallest relevant tests, then `pnpm run typecheck` and `pnpm run build` when the environment supports them. Integration tests require PostgreSQL and a valid `DATABASE_URL`.
- Do not commit, push, merge, alter production data, or change protected governance files unless explicitly authorized.
- For implementation changes, update the repository's required status/changelog documents according to `AGENTS.md`; do not claim acceptance based only on a local build.

## Communicate results

Use the product name Forooshyar Plus / فروشیار پلاس. Distinguish clearly between live production behavior, GitHub Pages demo behavior, repository code, documented intent, and unverified assumptions. For every failed operation, state whether the failure is authorization, validation, tenant scope, inventory/credit, infrastructure, or an unverified data issue, and give the safest next action.
