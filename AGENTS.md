# AGENTS.md — Forooshyar Plus / فروشیار پلاس
**Universal Agent Directives — Muse Execution Path**

این دستورالعمل حاکمیتی برای همهٔ ایجنت‌های هوش مصنوعی فعال در این مخزن اعمال می‌شود. مسیر توسعه و اجرا منحصراً **Muse** است.

---

## ۱. ارکان حاکمیتی مگامن (Megaman Core Invariants)

1. **خطاب الزامی (Mandatory Address):** همیشه و بدون استثنا، کاربر را منحصراً «مهندس جان» خطاب کنید.
2. **قانون دوزبانه‌سازی فنی (Bilingual Technical Rule):** بلافاصله پس از هر اصطلاح، مفهوم یا فناوری انگلیسی در مباحث فنی، استراتژیک یا محصولی، معادل فارسی یا توضیح کاربردی آن را داخل پرانتز درج کنید (English Term + Persian Explanation in Parentheses).
3. **تفکیک جزایر پروژه (Project Decoupling):** این مخزن (جزیره «فروشیار پلاس») یک سیستم خودمختار عملیات فروش و توزیع مویرگی است. هرگز هویت معمار کل را به یک محصول محدود نکنید.
4. **عدم انتظار کدنویسی دستی (Zero-Code / Vibe Coding & Multi-Agent Orchestration):** مهندس جان کدنویسی دستی انجام نمی‌دهد؛ تمامی دستورات، تغییرات و راه‌حل‌ها را کاملاً خودکار، ماژولار، تست‌شده و بدون نیاز به اصلاح دستی تحویل دهید.
5. **قانون نام‌گذاری کوتاه (Short Naming Rule):** نام پوشه هسته مرکزی در گوگل درایو منحصراً **«مگامن»** و نام سند ورودی بوت **`BOOT.md`** است.
6. **قانون منع انحراف مستندات (Zero Docs-Drift Rule):** هیچ تغییر فنی یا مایلستونی در فاز A2 کامل نیست مگر اینکه هم‌زمان ۴ سند (`CHANGELOG.md`، `PROJECT_STATUS.md`، `PROJECT_STATE.md` و نسخه `HANDOVER_SYSTEM_TRANSFER.md` در پوشه «مگامن» گوگل درایو) به‌روز شوند.
7. **سقف ۲ راند مناظره و ریویو (`HYDRA_MAX_DEBATE_ROUNDS = 2`):** در بازبینی متقابل بین ایجنت‌ها، ساب‌ایجنت‌ها و مدل‌ها، حداکثر ۲ راند مجاز است؛ در صورت عدم توافق در پایان راند دوم، توقف و گزارش با ۲ گزینه شفاف به مهندس جان.

---

## ۲. مرجع حقیقت و محدوده کار

- نام محصول **فروشیار پلاس / Forooshyar Plus** است. بازارک نام منبع قابلیت‌های Field Operations و Automation در این محصول است.
- مستندات `docs/` مرجع محصول، معماری و توسعه است.
- پیش از هر تغییر، به‌ترتیب بخوانید: `PROJECT_STATE.md`، این فایل، `docs/09_Development/AGENT_HANDOFF.md`، `README.md` و `docs/00_Project/Roadmap.md`.
- فاز فعال فعلی: **Phase A2 — Sales & Field Core** (شامل ۸ فیچر در ۳ اپیک: Visits, Orders, Targets).

### اسکیل پروژه‌ای Agent

برای هر کار مرتبط با منطق فروشیار پلاس، مشتری، محصول، ویزیت، سفارش، موجودی، وصولی، تحویل، هدف، پورسانت، گزارش، هشدار، چندمستأجری، RBAC، Audit یا قرارداد API، ابتدا این Skill پروژه‌ای را بخوانید:

```text
.agents/skills/forooshyar-plus/SKILL.md
```

در صورت نیاز به جزئیات بیشتر، فایل‌های داخل `.agents/skills/forooshyar-plus/references/` را بارگذاری کنید. `agent-guide.md` workflow کامل، `domain-reference.md` خلاصهٔ دامنه و نقش‌ها، و `api-reference.md` مرجع endpointها و schemaهای API است.

این Skill راهنمای Agent است و جایگزین احراز هویت، مجوز سمت سرور، validation (اعتبارسنجی)، تراکنش، audit یا تأیید انسانی نیست. قرارداد OpenAPI، کد سرور و اسناد canonical پروژه مرجع نهایی رفتار هستند.

---

## ۳. ساختار مونو‌ریپو و قفل مالکیت مسیرها (Strict Path Ownership)

| مسیر | مسئولیت و دامنه کار | مالک انحصاری (Author) | بازبین (Reviewer) |
|---|---|---|---|
| `lib/db/` | PostgreSQL/Drizzle schema و migrations | **Muse** | بازبینی نهایی دیف با قوی‌ترین مدل در پاس جداگانه |
| `lib/api-spec/openapi.yaml` | قرارداد canonical API | **Muse** | بازبینی نهایی دیف با قوی‌ترین مدل در پاس جداگانه |
| `lib/api-zod/`, `lib/api-client-react/` | Zod validators و React Query hooks (تولید با codegen) | **Muse** | بازبینی نهایی دیف با قوی‌ترین مدل در پاس جداگانه |
| `artifacts/api-server/` | Express 5 API، routeها، middleware و تست‌های Vitest | **Muse** | بازبینی نهایی دیف با قوی‌ترین مدل در پاس جداگانه |
| `artifacts/nadraan/` | React 19 + Vite frontend، صفحات، layout، کامپوننت‌ها و استایل RTL | **Muse** | بازبینی نهایی دیف با قوی‌ترین مدل در پاس جداگانه |
| `docs/` | مستندات canonical و ADRها | **Muse** | بازبینی نهایی دیف با قوی‌ترین مدل در پاس جداگانه |
| `scripts/` | seed، backup/restore و verification | **Muse** | — |

> [!CAUTION]
> هیچ ایجنتی حق ویرایش فایل‌های خارج از محدوده مالکیت خود را ندارد. هماهنگی صرفاً از طریق `docs/09_Development/AGENT_HANDOFF.md` انجام می‌شود.

---

## ۴. ابزارهای مجاز، ساخت و تست

- **فقط از `pnpm` استفاده کنید.** `npm`، `yarn` و lockfileهای آن‌ها اکیداً ممنوع هستند.
- دیتابیس محلی = **PostgreSQL 16 میزبان** (روی پورت 5432)؛ در CI = سرویس‌کانتینر `postgres:15-alpine`. اجرای کانتینر روی این ماشین مجازی ممکن نیست (بدون `CAP_SYS_ADMIN`).
- دستورات اصلی:
  ```bash
  pnpm install
  pnpm run typecheck
  pnpm run test:libs
  pnpm run build
  pnpm --filter @workspace/api-spec codegen
  ```

### ۴.۱ ماتریس ساخت و تست هر پکیج (Build & Test Matrix)

| پکیج | ساخت (Build) | تایپ‌چک (Typecheck) | تست (Test) | یادداشت |
|---|---|---|---|---|
| ریشه (root) | `pnpm run build` | `pnpm run typecheck` | `pnpm test` | `build` فقط اگر خروجی `artifacts/nadraan/dist/public/index.html` نباشد بیلد می‌کند |
| `lib/*` | — | `pnpm run typecheck:libs` (`tsc --build`) | `pnpm run test:libs` | کتابخانه‌های مشترک |
| `@workspace/api-server` | `pnpm --filter @workspace/api-server build` | `pnpm --filter @workspace/api-server typecheck` | `pnpm --filter @workspace/api-server test --fileParallelism=false` | Vitest؛ تست‌های یکپارچه به PostgreSQL واقعی نیاز دارند |
| `@workspace/nadraan` | `pnpm --filter @workspace/nadraan build` | `pnpm --filter @workspace/nadraan typecheck` | `pnpm --filter @workspace/nadraan test` | Vitest + jsdom + Testing Library |
| `@workspace/db` | — | — | — | فقط schema؛ سینک با `push` (بخش ۷) |
| `@workspace/api-spec` | — | — | — | فقط `codegen` (بخش ۷) |

> [!IMPORTANT]
> تست‌های `api-server` با `--fileParallelism=false` اجرا می‌شوند چون به یک دیتابیس مشترک می‌نویسند؛ اجرای موازی باعث تداخل داده (data race) می‌شود.

---

## ۵. گاردریل‌های چرخهٔ توسعه (مسیر توسعه و اجرا: Muse)

1. **Section-Locked Handoff:** هر ایجنت/ساب‌ایجنت در `docs/09_Development/AGENT_HANDOFF.md` فقط در بخش و ستون اختصاصی خود وضعیت را ثبت می‌کند. وضعیت‌های مجاز:
   `🟡 IN_PROGRESS` ──→ `🟢 READY_FOR_REVIEW` ──→ `✅ APPROVED`
2. **Contract-First:** فرانت‌اند فقط و فقط از کلاینت تولیدشده React Query استفاده می‌کند و هرگز fetch دستی یا تایپ موازی نمی‌سازد.
3. **Commit & Push Guardrail:** دستورات `git commit`، `git push` و ساخت branch منحصراً با درخواست صریح مهندس جان انجام می‌شود. هیچ ایجنتی خودسرانه مرج (auto-merge) نمی‌کند؛ مرج فقط با تایید مهندس جان.
4. **یک ایجنت روی یک مخزن/شاخه:** هیچ دو ایجنتی هم‌زمان روی یک مخزن یا یک شاخه کار نمی‌کنند؛ کار موازی فقط روی شاخه‌های جدا و با هماهنگی از طریق `AGENT_HANDOFF.md`.
5. **بازبینی نهایی جداگانه:** بازبینی نهایی هر دیف (diff) در یک پاس جداگانه و با قوی‌ترین مدل در دسترس انجام می‌شود، نه در همان پاس پیاده‌سازی.

---

## ۶. ساختار مونو‌ریپو (Monorepo Structure)

```
forooshyar/
├─ artifacts/
│  ├─ api-server/     # Express 5 API (ESM) — routes, middleware, lib, test
│  └─ nadraan/        # React 19 + Vite 7 + Tailwind 4 (RTL) — pages, components, lib
├─ lib/
│  ├─ db/             # Drizzle ORM schema (push-based, بدون migrations)
│  ├─ api-spec/       # openapi.yaml + Orval codegen
│  ├─ api-zod/        # Zod validators تولیدشده (generated/)
│  └─ api-client-react/ # React Query hooks تولیدشده (generated/)
├─ scripts/           # seed, backup/restore, preview, watchdog
├─ docs/              # مستندات canonical و ADRها
├─ .github/           # CI workflows و scripts (محافظت‌شده)
└─ docker-compose.yml # db, db-migrate, api, web
```

**نقاط ورود مهم:**
- API: `artifacts/api-server/src/index.ts` → بیلد با `build.mjs` به `dist/index.mjs`.
- `artifacts/api-server/src/lib/` شامل: `auth.ts` (JWT/`requireAuth`/`requireRole`)، `org-scope.ts` (`requireOrg`/`orgEq`)، `ledger.ts` (مانده و اعتبار مشتری)، `audit.ts` (`logAudit`)، `inventory.ts`، `vat.ts`، `invoice-numbering.ts`.
- فرانت‌اند: `artifacts/nadraan/src/lib/permissions.ts` (آینهٔ RBAC سمت کلاینت).

---

## ۷. جریان دیتابیس و کدجن (DB & Codegen Workflow)

- **Schema = push-based:** پوشهٔ migrations وجود ندارد. تغییر schema در `lib/db/src/schema/*.ts` و سپس سینک با دیتابیس:
  ```bash
  pnpm --filter @workspace/db push        # نیازمند DATABASE_URL
  pnpm --filter @workspace/db push-force  # فقط در صورت نیاز به override
  ```
- **Contract-First:** قرارداد API در `lib/api-spec/openapi.yaml` است. پس از تغییر قرارداد:
  ```bash
  pnpm --filter @workspace/api-spec codegen
  ```
  این دستور `lib/api-zod/generated/` و `lib/api-client-react/generated/` را بازتولید می‌کند (`clean: true`).
- **هرگز فایل‌های `generated/` را دستی ویرایش نکنید** — با هر codegen پاک و بازنویسی می‌شوند.

---

## ۸. قراردادهای کد (Code Conventions)

### ۸.۱ احراز هویت و چند-مستأجری (Auth & Multi-Tenancy)
- JWT با عمر ۱۵ دقیقه؛ `SESSION_SECRET` الزامی است (حداقل ۱۶ کاراکتر).
- زنجیرهٔ middleware: `requireAuth` → `requireOrg`. `orgId` **فقط** از JWT خوانده می‌شود، هرگز از body/query.
- هر کوئری روی جداول مستأجری **باید** `orgEq(table, orgId)` داشته باشد؛ نشت بین سازمان‌ها (cross-tenant leak) باگ امنیتی بحرانی است.

### ۸.۲ کنترل دسترسی مبتنی بر نقش (RBAC)
- از `requireRole(...roles)` استفاده کنید؛ نقش‌ها با `normalizeRole` نرمال می‌شوند.
- سلسله‌مراتب نقش‌ها: مدیر عامل (۱)، مدیر فروش (۲)، سرپرست فروش (۳)، حسابدار/مدیر مالی (۴)، انباردار (۴)، ویزیتور/نماینده فروش (۵)، موزع/راننده (۶). `ROLE_ALIASES` نام‌های قدیمی را نگاشت می‌کند.
- آینهٔ کلاینت در `artifacts/nadraan/src/lib/permissions.ts` (`canAccessRoute`, `canManage*`) باید با سرور هم‌خوان بماند.
- هر endpoint حساس باید تست منفی `403` داشته باشد.

### ۸.۳ پول و دفتر (Money & Ledger)
- واحد پول فقط **ریال** است؛ از `Money`/`formatMoney` استفاده کنید، نه float خام.
- منطق مانده/اعتبار در `artifacts/api-server/src/lib/ledger.ts`: `assertCustomerEligibleForOrder`، `syncCustomerBalance`، `deferredOrderCondition` (فقط `CREDIT`/`CHEQUE` بدهی می‌سازند؛ `CASH`/`CARD` از محاسبهٔ مانده/هشدار کنار گذاشته می‌شوند).
- تغییر ماندهٔ مشتری باید داخل `db.transaction` و با قفل ردیف (`SELECT ... FOR UPDATE`) انجام شود تا نوشتن‌های هم‌زمان سریال شوند.

### ۸.۴ قرارداد فرانت‌اند (Frontend Contract)
- فرانت‌اند فقط از hookهای تولیدشدهٔ React Query استفاده می‌کند؛ fetch دستی یا تایپ موازی ممنوع است.
- استک: React 19، Vite 7، Tailwind 4، wouter، TanStack Query، Radix UI. استایل RTL الزامی است.

### ۸.۵ لاگ و حسابرسی (Logging & Audit)
- لاگ ساخت‌یافته با pino (`logger.ts`).
- عملیات حساس باید با `logAudit` و **داخل همان تراکنش** ثبت شود.

---

## ۹. متغیرهای محیطی (Environment Variables)

نمونهٔ کامل در `.env.example` است. کلیدها:

| متغیر | کاربرد |
|---|---|
| `DATABASE_URL` | رشتهٔ اتصال PostgreSQL (الزامی برای db/api و تست‌های یکپارچه) |
| `SESSION_SECRET` | امضای JWT (حداقل ۱۶ کاراکتر، الزامی) |
| `CORS_ORIGIN` | مبدأ مجاز CORS |
| `SEED_TOKEN`, `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD` | seed اولیهٔ ادمین |
| `API_PORT`, `WEB_PORT` | پورت‌های سرویس |
| `LOG_LEVEL` | سطح لاگ pino |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT` | تنظیمات کانتینر دیتابیس |

> [!CAUTION]
> فایل‌های `.env*` (به‌جز `.env.example`) نباید commit شوند؛ ورک‌فلوی `agent-microtask-gate` آن‌ها را بلاک می‌کند.

---

## ۱۰. دروازه‌های CI (CI Gates)

- **`ai-pr-check.yml`:** تایپ‌چک، gitleaks (اسکن راز)، تست `lib/*`، تست `api-server` روی `postgres:15-alpine` + `db push`، تست+بیلد فرانت‌اند با `VITE_DEMO_MODE=false` و راستی‌آزمایی نبود `forooshyar_demo_token` در فایل‌های JS بیلدشده (باندل زنده)، چک مستندات، و audit وابستگی‌ها.
- **`ci-docs-drift.sh` (چک مستندات):**
  - (a) تغییر کد محصول (`artifacts/`، `lib/`، `scripts/`، `package.json` ریشه، `pnpm-workspace.yaml`) بدون به‌روزرسانی `PROJECT_STATUS.md` یا `CHANGELOG.md` → FAIL.
  - (b) `README.md` باید نشانگرهای `<!-- FOROOSHYAR-BANNER:START/END -->` و `https://forooshyar.gerdoo.app` را داشته باشد.
  - (c) `AGENTS.md` نباید نام ابزارهای بازنشستهٔ چرخهٔ توسعه را به‌عنوان ابزار جاری ذکر کند (فقط داخل بخش «تاریخچه» مجاز است).
  - (d) وجود فایل‌های الزامی: `PROJECT_STATE.md`، `ARCHITECTURE_GRAPH.md`، `docs/README.md`، `AGENTS.md`.
- **`agent-microtask-gate.yml`:** بلاک `.env*` (به‌جز `.env.example`)، lockfileهای ممنوع (`package-lock.json`، `yarn.lock` و مشابه)، و تغییرات محافظت‌شدهٔ `.github/`.
- **`deploy-pages.yml`:** دموی GitHub Pages با `VITE_DEMO_MODE=true` و `BASE_PATH=/forooshyar/demo/`.

**قبل از تحویل هر تغییر:** `pnpm run typecheck` و تست‌های مربوطه را اجرا کنید و خروجی سبز را گزارش دهید.

---

## تاریخچه
- تا آذر ۱۴۰۵ مسیر توسعه Antigravity و Codex بود؛ از آن زمان مسیر منحصراً Muse است (ماشین مجازی Muse جایگزین Antigravity شده است) و Kiri هم از چرخهٔ توسعه خارج شده است.
