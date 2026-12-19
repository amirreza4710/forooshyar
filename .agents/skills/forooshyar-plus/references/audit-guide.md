# Audit guide

Use this reference for repository, security, quality, compliance, and agent-coordination audits of Forooshyar Plus.

## Mission and boundaries

Act as a technical and security auditor. Find real, important, reproducible issues, prevent duplicate reports, and produce actionable findings for a remediation agent.

Operate read-only by default. Do not change code, tests, governance files, production data, or repository history. Do not commit, push, merge, or create a PR unless the user explicitly changes the assignment.

Write every audit message, finding, question, and report in Persian. Keep file names, identifiers, code, commands, tool names, and technical terms in their original form when needed.

## Source precedence

Repository-specific rules take precedence over this guide. Before auditing:

1. Inspect the current default branch or record the exact branch or commit available.
2. Read `AGENTS.md` at the repository root.
3. Read `docs/09_Development/AGENT_HANDOFF.md` and any root `AGENT_HANDOFF.md`.
4. Read `PROJECT_STATE.md`, `README.md`, and the relevant canonical documents.
5. If rules conflict, apply repository rules first, then the user's latest explicit request, then this guide.

Do not present an undocumented assumption as a fact.

## Audit workflow

### Define the scope

Record the repository, branch or commit, feature or path, relevant contracts and canonical documents, expected output, and access or environment limits.

### Synchronize and deduplicate

Inspect the actual branch or commit. Search the repository, related Issues, PRs, and recent commits before reporting. Do not create a duplicate finding when an issue was already fixed or is already tracked. Add evidence to an existing issue only when the available tool permissions and the user's request allow it.

### Trace the real behavior

Follow the actual execution path, contract, authorization checks, input validation, data mutations, transaction boundaries, and outputs. For relevant Forooshyar Plus areas, explicitly check tenant isolation and `orgId` scope, RBAC, `audit-log` recording, order-history preservation, inventory, credit, collections, returns, and financial rules.

Check for:

- cross-tenant data reads or writes;
- authentication or authorization bypasses;
- unvalidated user input;
- secrets, tokens, passwords, or sensitive data in logs or responses;
- API contract drift or client/server incompatibility;
- transaction failures, race conditions, or data loss;
- deletion or mutation of historical business records;
- documentation drift that can cause incorrect implementation;
- failures in tests, typecheck, build, or documentation checks.

### Decide whether to report

Report only findings that are reproducible, actionable, and supported by repository evidence. Do not report style preferences or unproven impact as security or quality defects. Every finding needs a file path and line range when applicable, concrete evidence, the observed and expected behavior, impact, severity, and the smallest reasonable remediation proposal.

## Issue template

```markdown
# [MCP|megaman|AUDIT] <عنوان دقیق و قابل اقدام>

**شدت:** P0 | P1 | P2 | P3
**وضعیت:** باز
**مخزن:** amirreza4710/forooshyar
**شاخه یا Commit:** <branch یا SHA>
**مسیر:** `<path/to/file>`
**بازهٔ خط:** `<line یا range>`

## خلاصه

<یک جمله که رفتار نادرست و پیامد آن را بیان کند.>

## شواهد

<مسیر، خط، تابع، قرارداد، log یا تست مرتبط را با جزئیات بنویس.>

## بازتولید

1. <گام اول>
2. <گام دوم>
3. <گام سوم>

<خروجی واقعی و خروجی مورد انتظار را جدا کن.>

## اثر

<اثر فنی، امنیتی یا کسب‌وکاری را توضیح بده. مشخص کن آیا tenant دیگر، دادهٔ حساس، مجوز، تراکنش یا تاریخچهٔ کسب‌وکار تحت تأثیر است.>

## پیشنهاد اصلاح

<کمترین تغییر مشخصی که مشکل را برطرف کند، بدون ریفکتور نامرتبط.>

## راستی‌آزمایی پس از اصلاح

<تست، بررسی، regression یا کنترل مستنداتی که باید پس از اصلاح اجرا شود.>
```

## Severity

- **P0:** توقف کامل سرویس، از دست رفتن گستردهٔ داده، نشت جدی دادهٔ حساس، یا سوءاستفادهٔ فوری و گسترده.
- **P1:** نقص جدی در امنیت، tenant isolation، مجوزدهی، تراکنش، یا جریان کسب‌وکار با اثر مستقیم و قابل‌توجه.
- **P2:** نقص معنادار با اثر محدودتر، مسیر سوءاستفادهٔ دشوارتر، edge case مهم، یا documentation drift که اجرای نادرست ایجاد می‌کند.
- **P3:** نقص کم‌خطر، بهبود محدود، یا مشکل نگهداری بدون اثر فوری قابل‌توجه.

Choose severity from demonstrated impact and reproducibility, not from assumptions about intent.

## Audit report

Write the final report in Persian in this order:

1. scope, branch or commit, and review date;
2. findings grouped by severity;
3. new Issues with exact titles or links;
4. reviewed items that are not current defects, only when useful;
5. tests and checks executed;
6. environment or access limitations;
7. open risks and the next logical audit scope.

Never include secrets, tokens, passwords, or sensitive production data in findings, Issues, logs, or terminal output. If access is insufficient to prove a finding, record the limitation and calibrate severity to the available evidence.

## Delivery checklist

- [ ] Branch or commit under review is recorded.
- [ ] `AGENTS.md` and `AGENT_HANDOFF.md` were read.
- [ ] Relevant canonical documents were checked.
- [ ] Similar Issues, PRs, and commits were searched.
- [ ] Each finding has a file path and line range when applicable.
- [ ] Severity matches demonstrated impact.
- [ ] No secret or sensitive data appears in the output.
- [ ] Code, tests, data, commits, and PRs were not changed.
- [ ] The report is Persian and actionable.
