<!-- FOROOSHYAR-BANNER:START -->
<!-- CI: این نشانگرها بارِ CI دارند — چک (b) در .github/scripts/ci-docs-drift.sh به وجود آن‌ها و آدرس دموی زنده وابسته است؛ در بازطراحی بنر حذفشان نکنید. -->
<div align="center">

# فروشیار پلاس — Forooshyar Plus

**پلتفرم عملیات فروش و توزیع** — مدیریت عملیات میدانی، مشتریان، محصولات، سفارش‌ها، وصول و کنترل مدیریتی شرکت‌های پخش

<p>
  <a href="https://github.com/amirreza4710/forooshyar/actions/workflows/ai-pr-check.yml"><img src="https://github.com/amirreza4710/forooshyar/actions/workflows/ai-pr-check.yml/badge.svg" alt="CI: AI PR Safety &amp; Test Check" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-green.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Stack-React%2019%20%7C%20Express%205%20%7C%20Drizzle%20ORM-blue.svg" alt="Tech Stack" />
</p>

<p>
  <strong>دموی زنده:</strong> <a href="https://forooshyar.gerdoo.app">https://forooshyar.gerdoo.app</a>
</p>

</div>
<!-- FOROOSHYAR-BANNER:END -->

فروشیار پلاس یک **Sales & Distribution Operating Platform** برای مدیریت عملیات میدانی، مشتریان، محصولات، سفارش‌ها، وصول و کنترل مدیریتی شرکت‌های پخش است. قابلیت‌های بازارک در لایه‌های Field Operations و Automation این محصول ادغام شده‌اند. چشم‌انداز داخلی محصول، تبدیل تدریجی به **Domain-Driven Business Operating Platform** است؛ این چشم‌انداز مجوز افزودن قابلیت‌های خارج از MVP نیست.

## وضعیت فعلی

| مورد | وضعیت |
|---|---|
| Checkpoint رسمی | **A1 — Operational Foundation (Approved & Frozen)** |
| Checkpoint فعال | **A2 — Sales & Field Core (Visits, Orders Credit Link, Targets)** |
| چندمستأجری | **پیاده‌شده** — دیتابیس مشترک + `organization_id` روی همهٔ جدول‌های مستأجر (PR #96) |
| دموی زنده | **[forooshyar.gerdoo.app](https://forooshyar.gerdoo.app)** — استقرار پایلوت روی Gerdoo |
| MVP Scope | Frozen |
| MVP Backlog فعال | 14 Epic و 41 Feature |
| Frozen baseline | v2.4: 11 Epic و 32 Feature |
| معماری اجرایی | Modular Monolith با Bounded Contextهای روشن + چندمستأجری shared-DB |
| کار جاری | Phase A2 (Sales & Field Core)؛ A5 و Design Partner آمادهٔ پایلوت |

## مرجعیت اسناد (Source of Truth) و از کجا شروع کنیم؟

این فایل (root `README.md`) صرفاً یک نقطه ورود و سند راهبری است و جایگزین مستندات اصلی در پوشه `docs/` نمی‌شود. هرگونه تغییر در دامنه محصول (Scope) یا پشته فناوری (Stack) نیازمند ثبت یک Decision Record و به‌روزرسانی اسناد حاکمیتی است.

مرجعیت اسناد به شرح زیر است:
- فایل **`PROJECT_STATE.md`**: نمایانگر وضعیت عملیاتی و جاری پروژه.
- فایل **`AGENTS.md`**: تعریف‌کننده قوانین و دستورالعمل‌های اجرایی برای Agentها.
- پوشه **`docs/`**: مرجع اصلی (Canonical) برای مستندات محصول، کسب‌وکار، معماری، تجربه کاربری و توسعه.

لطفاً همیشه کار را با خواندن اسناد به ترتیب زیر آغاز کنید:

1. [PROJECT_STATE.md](./PROJECT_STATE.md)
2. [AGENTS.md](./AGENTS.md)
3. [README.md](./README.md)
4. [Governance v2.4](./docs/00_Project/governance-v2.4/README.md)
5. [Roadmap v2.4](./docs/00_Project/Roadmap.md)
6. [Documentation Index](./docs/README.md)

ترتیب حاکمیت:

```text
Business Constitution
→ Accepted Decision Records
→ Master Specification
→ MVP Scope
→ Checkpoint 1.6
→ Frozen MVP Backlog
→ Roadmap
→ Sprint Artifacts and Code
```

## اسکیل هوش مصنوعی فروشیار پلاس

اسکیل (Skill) فروشیار پلاس راهنمای آماده‌ای برای ایجنت‌های هوش مصنوعی است. ایجنت با خواندن آن می‌فهمد چطور با مشتری، محصول، ویزیت، سفارش، موجودی، وصولی، تحویل، هدف فروش، پورسانت، گزارش و هشدارهای عملیاتی کار کند. قوانین مهم مثل جداسازی سازمان‌ها، دسترسی نقش‌ها، کنترل سقف اعتبار، جلوگیری از فروش بیشتر از موجودی، ثبت Audit (ممیزی) و نیاز به تأیید انسانی برای تصمیم‌های مالی پرخطر نیز در آن آمده است.

فایل اسکیل در مسیر زیر قرار دارد و فقط شامل راهنما و مرجع API است؛ به کد اجرایی اپلیکیشن دست نمی‌زند:

```text
.agents/skills/forooshyar-plus/
├── SKILL.md
└── references/
    ├── agent-guide.md
    ├── domain-reference.md
    └── api-reference.md
```

### روش اول: استفادهٔ پروژه‌ای

این روش برای ایجنت‌هایی است که اسکیل‌های داخل پروژه را از مسیر `.agents/skills/` می‌خوانند. ریپو را دریافت کنید و ایجنت را از ریشهٔ پروژه اجرا کنید:

```bash
git clone https://github.com/Amirreza4710/forooshyar.git
cd forooshyar
```

سپس در تنظیمات ایجنت یا پیام آغاز کار، مسیر زیر را به‌عنوان اسکیل پروژه معرفی کنید:

```text
.agents/skills/forooshyar-plus/SKILL.md
```

ایجنت باید قبل از کارهای مربوط به فروشیار، `SKILL.md` را بخواند و در صورت نیاز به جزئیات بیشتر، فایل‌های داخل `references/` را بارگذاری کند. این روش نیازی به نصب وابستگی یا تغییر کد برنامه ندارد.

### روش دوم: نصب در کتابخانهٔ اسکیل یا ارسال به ایجنت دیگر

برای Manus یا هر محیطی که بستهٔ `.skill` را می‌پذیرد، از ریشهٔ ریپو بسته بسازید:

```bash
python3 /home/ubuntu/skills/skill-creator/scripts/package_skill.py \
  .agents/skills/forooshyar-plus \
  ./forooshyar-plus.skill
```

فایل `forooshyar-plus.skill` را در کتابخانهٔ اسکیل ایجنت ذخیره کنید یا به نشست ایجنت پیوست کنید. اگر ایجنت فایل `.skill` را نمی‌شناسد، آن را باز کنید و پوشهٔ `forooshyar-plus` را در پوشهٔ اسکیل همان ایجنت قرار دهید؛ فایل `SKILL.md` باید در ریشهٔ پوشه بماند.

برای نصب شخصی در Manus می‌توان پوشه را در مسیر اسکیل کاربر کپی کرد:

```bash
mkdir -p ~/.manus/user-skills
cp -R .agents/skills/forooshyar-plus ~/.manus/user-skills/
```

پس از نصب، از ایجنت بخواهید برای کارهایی مثل «گزارش صبحگاهی فروش»، «بررسی سفارش اعتباری» یا «تحلیل هشدارهای موجودی» از اسکیل `forooshyar-plus` استفاده کند. اسکیل فقط راهنمای تصمیم‌گیری و کار با قراردادهای موجود است و به‌تنهایی مجوز تغییر داده، تأیید اعتبار یا ثبت سفارش را ایجاد نمی‌کند.

## محدوده MVP

Epicهای متعهد:

1. Authentication & Access
2. Role-Based Dashboard
3. Customers
4. Products & Pricing
5. Orders
6. Targets
7. KPI
8. Commission
9. Collections
10. Reports
11. Basic Settings
12. Field Operations
13. Operational Alerts
14. Automation

موارد خارج از MVP:

- Billing Engine و Automated Invoicing
- Message Broker و Transactional Outbox
- Partner Portal و Automated Payout
- Marketplace
- Microservices
- Autonomous AI Agents

## پشته فنی فعلی مخزن (Architecture / Technical Context)

پشته (Stack) پیاده‌سازی شده و قطعی در این مخزن به شرح زیر است:
| لایه | تکنولوژی |
|---|---|
| Frontend | React 19 + Vite + TypeScript + Tailwind CSS 4 + shadcn/ui |
| Backend | Express 5 + JWT + Pino |
| Database | PostgreSQL + Drizzle ORM |
| API Contract | OpenAPI → Orval → React Query + Zod |

> **هشدار مهم:** هرگونه ارجاع تاریخی یا خارجی به `FastAPI` یا `Next.js` در مستندات، غیررسمی و منسوخ تلقی می‌شود، مگر آنکه با یک Decision Record جدید در آینده تصویب گردد. در حال حاضر، هیچ‌گونه مهاجرت، ادغام، جایگزینی یا تغییر در این پشته (Stack) تایید نشده است. تمام Agentها موظفند اجرای فعلی مخزن و مستندات حاکمیتی کنونی را به‌عنوان تنها مرجع معتبر بشناسند. هر تغییر آینده در پشته باید از طریق ثبت یک Decision Record انجام شده و به‌طور همزمان در اسناد `README`، `PROJECT_STATE`، `AGENTS`، `Roadmap` و `docs/README` به‌روزرسانی شود.

## راه‌اندازی مخزن موجود

```bash
pnpm install
pnpm --filter @workspace/db run push
pnpm --filter @workspace/api-server run dev
pnpm --filter nadraan run dev
```

بررسی:

```bash
pnpm run typecheck
pnpm run build
pnpm run test
```

> `pnpm run test` شامل تست‌های integration است و به یک PostgreSQL در دسترس نیاز دارد؛ بدون `DATABASE_URL` عمداً شکست می‌خورد تا تست‌ها بی‌صدا رد نشوند.

## اجرای محلی با Docker (محیط پذیرش)

```bash
cp .env.example .env    # سپس SESSION_SECRET و SEED_ADMIN_PASSWORD را پر کنید
pnpm install
docker compose up --build
```

- وب: `http://localhost` — API از مسیر داخلی `http://localhost/api/...` (پراکسی Nginx داخل سرویس `web`) و `http://localhost:3000/api/...` برای اجرای مستقیم اسکریپت‌ها.
- `SESSION_SECRET` و `SEED_ADMIN_PASSWORD` اجباری‌اند و در مخزن هیچ مقدار پیش‌فرضی ندارند؛ `docker compose` بدون `.env` با پیام واضح متوقف می‌شود.
- تست‌ها با دیتابیس کانتینری:

```bash
docker compose up -d
pnpm --filter @workspace/db run push
pnpm run test
```

### توپولوژی ثابت‌شده (عمدی)

| سرویس | انتشار روی هاست | دلیل |
|---|---|---|
| `web` | `0.0.0.0:80` | تنها سرویس عمومی؛ Nginx هم SPA را سرو می‌کند و هم `/api` را پروکسی می‌کند |
| `api` | `127.0.0.1:3000` | اسکریپت‌های Sprint 0 (health، login) مستقیماً از روی هاست به آن نیاز دارند |
| `db` | `127.0.0.1:5432` | `drizzle-kit push` و تست‌های integration از روی هاست به آن نیاز دارند |

`api` و `db` فقط روی loopback منتشر می‌شوند، نه روی شبکهٔ بیرونی. استقرار تولیدی (پایلوت) روی **Gerdoo** انجام می‌شود: ایمیج `api` فرانت‌اند را سرو می‌کند و مایگریشن دیتابیس را در استارتاپ اجرا می‌کند (PR #94)؛ دموی زنده: https://forooshyar.gerdoo.app.

## Sprint 0 Freeze Gate (تاریخی — Checkpoint 1.7 فریز شده است)

این گیت مربوط به فریز Checkpoint 1.7 بود و اکنون تاریخی محسوب می‌شود؛ اسکریپت‌های زیر همچنان در مخزن موجودند و برای راستی‌آزمایی محیط هدف به‌کار می‌روند:

برای ارتقای Candidate به Checkpoint 1.7 باید روی محیط هدف ثبت شود:

- Frontend production build
- Docker Compose runtime verification
- Backend tests inside container
- Health/Readiness checks
- PostgreSQL backup/restore
- Seed Admin login
- Admin password rotation

اسکریپت‌های عملیاتی Sprint 0 در مخزن در دسترس هستند (تأیید شده):
- `./scripts/Initialize-Farakhorasan.ps1`
- `./scripts/Backup-Database.ps1`
- `./scripts/Restore-Database.ps1`
- `./scripts/Verify-Sprint0.ps1`

جهت تایید Sprint 0 باید این اسکریپت‌ها مطابق راهنمای موجود در `PROJECT_STATE.md` با موفقیت روی محیط هدف اجرا شوند.

## قواعد ضد کمال‌گرایی

- هم‌زمان فقط یک Workstream فعال است.
- Feature جدید به‌صورت پیش‌فرض Post-MVP است.
- طراحی نهایی فقط برای Sprint جاری انجام می‌شود.
- Scope Review برای حذف و کوچک‌سازی است.
- پیشرفت با Demo و Working Software سنجیده می‌شود.
