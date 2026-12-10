# وضعیت پروژه — فروشیار پلاس

## دور دوم دروازه CI، بخش ۲ (PR-D2) — 2026-12-10 (بدون مرج؛ در انتظار تایید مهندس جان)

- **وضعیت مأموریت:** ✅ آماده بازبینی — ادامه بسته دوم بازبینی منطق چک‌ها (پس از مرج PR-D1 ‏#105‏): حذف تکرار تست/بیلد از جاب Audit (حالا فقط scope + بازخورد + assertion نهایی)؛ استثنای باریک پین نسخه در گاردریل scope؛ سه سطل failed/skipped/passed و کامنت واحد به‌روزشونده در Audit؛ دقت چک (c) انحراف مستندات؛ گسترش چک (a)؛ مستندسازی مارکر بنر در README؛ پین SHA همه ورک‌فلوها؛ حذف gmini-check مرده؛ پاک‌سازی Pages/docs؛ بازنویسی MERGE_CHECKS.md؛ هشدار اندازه PR؛ ارتقای Dependency Audit به بلوکه‌کننده برای high/critical (تصمیم مهندس جان — گزینه میانی).
- **تغییرها:** جاب Audit دیگر سرویس Postgres، نصب، db push، تایپ‌چک، تست‌ها و بیلدها را اجرا نمی‌کند — همان تست‌ها در `ai-pr-check.yml` می‌مانند و چک الزامی‌اند (بیلد api-server در PR-D1 به آنجا منتقل شد، پس پوششی گم نمی‌شود)؛ استثنای scope فقط وقتی اعمال می‌شود که *همه* خط‌های تغییرکرده یک فایل، پین نسخه (`pnpm@X.Y.Z` یا `version: X.Y.Z`) باشند — خط RUN در Dockerfile یا بازتولید lockfile همچنان violation است؛ کامنت Audit به‌جای «failed» برای قدم‌های اسکیپ‌شده، سه سطل جدا دارد و با مارکر پایدار در همان کامنت به‌روز می‌شود؛ چک (c) حالا case-insensitive است و بلاک کد فنس‌دار و URL را نادیده می‌گیرد؛ چک (a) حالا `scripts/` و `package.json`/`pnpm-workspace.yaml` را هم «کد محصول» حساب می‌کند (دروازه زنده است — بخش ۱ fetch-depth را درست کرد)؛ `gmini-check.yaml` حذف شد (اسکلیشن به Jules مرده + دسترسی‌های write گسترده + Final Gate قرمزِ بی‌اثر)؛ pnpm در `deploy-pages.yml` به 11.21.0 پین شد (`VITE_DEMO_MODE: true` دست نخورده)؛ تریگر شاخه ناموجود `work` از `docs.yml` حذف شد؛ `MERGE_CHECKS.md` با وضعیت واقعی Protection (شش چک، strict، ‏enforce_admins=true‏، الزام PR با ۰ تاییدیه) و قانون «هرگز دور نزن» بازنویسی شد؛ هشدار اندازه PR (بالای ~۳۰۰ خط بدون کد generated) فقط warning است، نه violation.
- **ارتقای Dependency Audit (‏F3-promotion‏):** جاب حالا `pnpm audit --prod --audit-level=high` اجرا می‌کند و `continue-on-error` برداشته شد — یافته high/critical جاب را قرمز می‌کند؛ moderate/low فقط در لاگ گزارش می‌شوند. اولین ران روی main تمیز بود («No known vulnerabilities found»)، پس ران این PR هم باید سبز شود؛ اگر نشد، یافته واقعی است، نه مشکل دروازه. افزودن «Dependency Audit» به چک‌های الزامی Branch Protection قدم جداست و پس از مرج این PR با API انجام می‌شود (با من نبود).
- **اجرا نشده (صریحاً):** ران سبز CI روی این PR — شاخه پوش نشده است؛ دروازه نهایی = CI (به‌ویژه اولین اجرای جاب Audit پس از حذف قدم‌ها و کامنت به‌روزشونده).
- **باقی‌مانده:** افزودن «Dependency Audit» به چک‌های الزامی پس از مرج؛ اسکریپت یتیم `scripts/gemini_gate.py` پس از حذف gmini-check (حذف آن خارج از اسکوپ این PR بود)؛ بازتولید `graphify-out/GRAPH_REPORT.md` (از ژوئیه ۲۰۲۶ قدیمی است).

## دور دوم دروازه CI، بخش ۱ (PR-D1) — 2026-12-10 (مرج‌شده در main — 09c0b21، ‏PR #105)

- **وضعیت مأموریت:** ✅ آماده بازبینی — رفع ۴ یافته از بازبینی منطق چک‌ها (هر دو بسته تایید شد): ‏F1‏ بحرانی (چک (a) انحراف مستندات در CI مرده بود — چک‌اوت docs-check کم‌عمق بود و merge-base هیچ‌وقت حل نمی‌شد؛ اسکریپت چک (a) را با هشدار SKIP می‌کرد و جاب سبز می‌شد — اثبات‌شده با لاگ واقعی CI ران #104)، ‏F3‏ (اسکن سکرت + ممیزی وابستگی)، ‏F7-add‏ (پوشش بیلد api-server)، ‏F12‏ (حذف استپ لینت الکی).
- **تغییرها:** جاب docs-check با `fetch-depth: 0` چک‌اوت می‌کند و اسکریپت انحراف اگر در CI بیس را حل نکند FAIL می‌دهد (محلی همچنان هشدار + SKIP)؛ استپ Secret Scan با `gitleaks/gitleaks-action@v2` (پین به SHA کامیت `ff98106e`، بدون لایسنس — لایسنس فقط برای حساب سازمانی لازم است و این ریپو حساب شخصی است؛ اسکن بازه کامیت‌های PR است پس سکرت‌های قدیمی تاریخچه را فلگ نمی‌کند؛ کامنت PR خاموش است چون ورک‌فلو فقط `contents: read` دارد) به جاب Typecheck اضافه شد و با چک الزامی موجود بلوکه می‌کند؛ جاب جدید «Dependency Audit» با `pnpm audit --prod` و `continue-on-error: true` (مشورتی، بلوکه نمی‌کند؛ افزودن به چک‌های الزامی تصمیم جداست)؛ استپ «Build API Server» (`pnpm --filter @workspace/api-server run build`) به جاب api-server-tests اضافه شد — بیلد پروداکشن api-server تا پیش از این فقط در جاب Audit وریفای می‌شد؛ استپ «Lint Code Architecture» حذف شد (اسکریپت `lint` در ریشه وجود نداشت و همیشه no-op بود).
- **اجرا نشده (صریحاً):** ران سبز CI روی این PR — شاخه پوش نشده است؛ دروازه نهایی = CI (به‌ویژه اولین اجرای واقعی استپ gitleaks و جاب Dependency Audit).
- **باقی‌مانده:** بخش ۲ (PR-D2) پس از مرج این PR — باریک‌کردن گاردریل scope، شفافیت کامنت Audit، حذف تکرار از Audit، دقت چک (c)، گسترش چک (a)، مستندسازی مارکر بنر، پین SHA همه ورک‌فلوها، حذف/اصلاح gmini-check، پاک‌سازی Pages/docs، به‌روزرسانی MERGE_CHECKS.md، هشدار اندازه PR.

## چک انحراف مستندات در CI (PR-C — docs-drift) — 2026-12-10 (مرج‌شده در main — 2ec1557، ‏PR #104)

- **وضعیت مأموریت:** ✅ آماده بازبینی — اسکریپت دترمینستیک `.github/scripts/ci-docs-drift.sh` (bash، بدون وابستگی جدید) ساخته شد و به جاب «Mandatory Docs Check» ورک‌فلو `ai-pr-check.yml` وصل شد (فقط همان جاب؛ ۴ جاب دیگر دست نخورده). چک‌های وجود فایل که قبلاً مستقیم در ورک‌فلو بودند، به اسکریپت منتقل شدند تا اجرای محلی و CI یکسان باشد.
- **چک‌ها:** ‏(a) لمس کد محصول (`artifacts/` یا `lib/`) بدون `PROJECT_STATUS.md`/`CHANGELOG.md` → ‏FAIL‏ (مبنا: `git diff --name-only <merge-base> HEAD` با `$GITHUB_BASE_REF`؛ اگر بیس حل نشود، هشدار + ‏SKIP‏، نه FAIL)؛ ‏(b) بنر `README.md` (نشانگرهای `FOROOSHYAR-BANNER` + آدرس `https://forooshyar.gerdoo.app`)؛ ‏(c) نبود «Antigravity»/«Kiri» به‌عنوان ابزار جاری در `AGENTS.md` (رخداد داخل بخش «تاریخچه» — با زیربخش‌هایش — مجاز است)؛ ‏(d) وجود `PROJECT_STATE.md` ،`ARCHITECTURE_GRAPH.md` ،`docs/README.md` ،`AGENTS.md`.
- **شواهد سبز:** ‏`bash -n` اسکریپت + اعتبارسنجی YAML ورک‌فلو خروج ۰؛ چک (b) در ورک‌تری اسکرچ با نشانگرهای بنر ✅؛ چک (c) در ورک‌تری اسکرچ با `AGENTS.md` پاک + بخش «تاریخچه» ✅ (شامل زیربخش تاریخچه)؛ چک (a) روی تغییر مصنوعی زیر `artifacts/` بدون سند، با پیام روشن ❌ FAIL داد و با افزودن `PROJECT_STATUS.md` سبز شد؛ مسیر SKIP چک (a) با بیس ناموجود هم وریفای شد (هشدار + ادامه).
- **وضعیت پس از مرج PR-A و PR-B:** هر دو PR مرج شده‌اند (‏#102 و #103)؛ چک‌های (b) و (c) روی `main` باید سبز شوند و سبز شدن جاب docs-check در CI همین PR نشانهٔ درست کار کردن اسکریپت است.
- **باقی‌مانده:** سبز شدن جاب «Mandatory Docs Check» در CI همین PR باید دیده شود؛ سطر جدول جاب docs-check در `docs/09_Development/MERGE_CHECKS.md` هنوز فقط چک‌های وجود فایل را می‌گوید و با چک‌های جدید به‌روز نشده (خارج از اسکوپ این PR، پیشنهاد پیگیری جداگانه).
- **رفع قرمزی Audit (گاردریل scope):** جاب «Audit Agent Changes» روی این PR قرمز شد — گاردریل `agent-microtask-gate.yml` تغییر `.github/` را با فایل‌های `scripts/` در یک PR ممنوع می‌کند (`Protected .github/ changes cannot be mixed with app/lib/package files: scripts/ci-docs-drift.sh`). علت رفع شد، نه دروازه دور زده شد: اسکریپت به `.github/scripts/ci-docs-drift.sh` منتقل شد (مکان استاندارد اسکریپت‌های ورک‌فلو؛ خود اسکریپت بخشی از تغییر ورک‌فلو است، نه کد محصول) و ورک‌فلو به مسیر جدید اشاره می‌کند. چک‌ها همچنان اجرا می‌شوند و باید سبز شوند.
- **یادداشت:** بدون تغییر منطق محصول، بدون تغییر اسکیما، بدون وابستگی جدید؛ `pnpm run typecheck` لازم نبود (هیچ فایل TS لمس نشد).

## اصلاح حاکمیتی AGENTS.md (T4 / PR-A) — 2026-12-10 (مرج‌شده در main — a18c66c، ‏PR #102)

- **وضعیت مأموریت:** ✅ مرج‌شده — فقط `AGENTS.md` (+ این یادداشت در `PROJECT_STATUS.md`)؛ مالکیت انحصاری `lib/db/`، `lib/api-spec/`، `lib/api-zod/`، `lib/api-client-react/`، `artifacts/api-server/`، `docs/` و `scripts/` از Antigravity به **Muse** منتقل شد؛ مالک `artifacts/nadraan/` از Codex به **Muse**؛ بازبین همهٔ مسیرها «بازبینی نهایی دیف با قوی‌ترین مدل در پاس جداگانه» است. §۴: دیتابیس محلی = PostgreSQL 16 میزبان، در CI = سرویس‌کانتینر `postgres:15-alpine`؛ اجرای کانتینر روی این VM ممکن نیست (بدون `CAP_SYS_ADMIN`). §۵ برای چرخهٔ پسا-Antigravity بازنویسی شد (Muse مسیر توسعه و اجرا؛ بدون دو ایجنت هم‌زمان روی یک مخزن/شاخه؛ بدون auto-merge).
- **بدون تغییر:** ارکان §۱ مگامن و سقف ۲ راند مناظره (HYDRA) و قانون دوزبانه‌سازی فنی دست نخورده‌اند؛ بدون تغییر منطق محصول، بدون تغییر اسکیما، بدون وابستگی جدید.
- **شواهد:** `grep -i kiri AGENTS.md` ‏۰ مورد؛ `grep -i antigravity AGENTS.md` ‏۱ مورد — فقط یادداشت تاریخی عمدی در بخش «تاریخچه» در انتهای سند؛ `git diff --stat` فقط ۲ فایل.
- **ریسک:** نسخهٔ `PROJECT_STATUS.md` در checkout اصلی تغییرات ثبت‌نشده دارد — هنگام مرج این شاخه، این یادداشت ممکن است با آن تغییرات تداخل کند و نیازمند حل دستی باشد.

## دروازه CI و مسیر توسعه پایدار (PR-1) — 2026-12-10 (مرج‌شده در main — a06442a، ‏PR #101)

- **وضعیت مأموریت:** ✅ مرج‌شده — ورک‌فلو `ai-pr-check.yml` به ۵ جاب جدا تقسیم شد (`Typecheck`، `Library Tests (no database)`، `API Server Tests`، `Frontend Tests & Build`، `Mandatory Docs Check`)؛ `permissions: contents: read`، `concurrency` با لغو ران قدیمی، و پین اکشن‌ها به SHA کامیت اضافه شد. بدون تغییر منطق محصول و بدون تغییر اسکیما.
- **شواهد سبز:** `pnpm run test:libs` بدون `DATABASE_URL` خروج ۰ — **۳۵/۳۵** (‏`api-client-react` ‏۱۴، ‏`api-zod` ‏۲۱)؛ YAML ورک‌فلو معتبر؛ نصب frozen با pnpm ‏۱۱٫۲۱٫۰ (نسخه CI) خروج ۰؛ هر چهار فایل `docs-check` موجودند.
- **یافته‌های T3 (فقط گزارش، رفع نشده):** ‏gitleaks ‏۸٫۲۷٫۰ روی درخت کاری ۴ مورد (همه `generic-api-key`، همه مقدار تستی: ‏`vitest.config.ts:13`، ‏`auth.test.ts:21`، ‏`tier1-feature-coverage.test.ts:183`، ‏`tests/test_failure_modes.py:43`) و روی تاریخچه ۹ مورد (۵ مورد اضافه: ‏`SESSION_SECRET` هاردکدشده در `docker-compose.yml:27` و `.replit:28` در کامیت‌های قدیمی)؛ ‏`pnpm audit --prod` اجرا نشد (ریجستری پروکسی، خطای ۴۰۳ روی endpoint ممیزی).
- **اجرا نشده (صریحاً):** تست‌های `api-server` روی این VM اجرا نشد (PostgreSQL روی ۵۴۳۲ در دسترس نیست — `ECONNREFUSED`)؛ دروازه نهایی = CI.
- **باقی‌مانده:** Branch Protection روی `main` اعمال شد (۶ چک الزامی؛ `enforce_admins` خاموش)؛ اصلاح `AGENTS.md` (مالک‌ها و Kiri) فقط به‌صورت پیشنهاد در توضیح PR آمده و اعمال نشده.
- **یادداشت:** `postgres:15-alpine` عمداً نگه داشته شد (نسخه وریفای‌شده در CI)؛ `pnpm install` در CI از این پس `--frozen-lockfile` است.

## تکمیل E2E و یکسان‌سازی sync/batch — 2026-12-08 (با تایید مهندس جان)

- **وضعیت مأموریت:** ✅ E2E **۱۰۴/۱۰۴** — Tier 1: ۴۵/۴۵، Tier 2: ۴۵/۴۵، Tier 3: ۹/۹، Tier 4: ۵/۵؛ تست‌های api-server **۲۷۹/۲۷۹** سبز؛ تایپ‌چک خروج ۰.
- **اصلاح شد:** T2-F5-03 (تست حالا رد FK با 23503 را assert می‌کند)؛ T3-X-04 (‏`intentId` با UUID)؛ یکسان‌سازی `sync/batch`: سقف اعتبار و چک برگشتی مثل کمبود موجودی فقط همان سفارش را با `FLAGGED_FOR_MANAGER_REVIEW` به `conflicts[]` می‌فرستند و بچ ۲۰۰ می‌گیرد (کدهای `CREDIT_LIMIT_EXCEEDED` / `BOUNCED_CHECK` در `ledger.ts`؛ تست واحدی قفل‌شده بازنویسی + ۱ تست جدید).
- **محیط:** ‏`SEED_ADMIN_USERNAME` به `admin` تغییر کرد تا با کاربر پایلوت تداخل نکند؛ اجرای E2E نیازمند `DATABASE_URL` است؛ اسکریپت `restore` به `scripts/package.json` اضافه شد.
- **یادداشت:** بدون کامیت/پوش؛ همگام‌سازی `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» معلق (دستی)؛ تانل عمومی همچنان ۴۰۴.

## رفع شکست‌های E2E — 2026-12-08 (با تایید مهندس جان)

- **وضعیت مأموریت:** ✅ E2E **۱۰۲/۱۰۴** (از ۴۹/۱۰۴) — Tier 1: ۴۵/۴۵، Tier 2: ۴۴/۴۵، Tier 3: ۸/۹، Tier 4: ۵/۵؛ تست‌های api-server **۲۷۸/۲۷۸** سبز؛ تایپ‌چک خروج ۰.
- **ساخته شد:** ۴ اسکریپت (`restore-db.mjs`، `verify-integrity.mjs`، `import-pilot-csv.mjs`، `pilot-kpi-report.mjs`) + ۴ سند (`PERMISSION_MATRIX.md`، `RELEASE_NOTES.md`، `Runbook.md`، `Deployment.md`).
- **اصلاح شد:** گزارش فروش برای راننده/انباردار ۴۰۳؛ پورسانت وصولی به صاحب سفارش؛ سفارش کم‌موجودی در `sync/batch` به `conflicts[]` می‌رود (۲۰۰)؛ اسنیپت‌های E2E زیر `artifacts/api-server/.e2e-snippets/`؛ باندل nadraan با `VITE_DEMO_MODE=false` (بدون توکن دمو)؛ پیش‌نمایش با `SEED_TOKEN` ری‌استارت شد.
- **باقی‌مانده (۲):** T2-F5-03 (FK جلوی یتیم شدن `visit_id` را می‌گیرد) و T3-X-04 (Hydra شناسهٔ غیر UUID می‌خواهد در برابر اسکیمای UUID) — هر دو تعارض تست با مشخصات/زیرساخت.
- **تصمیم معلق:** یکسان‌سازی رفتار سقف اعتبار/چک برگشتی در `sync/batch` با رفتار کمبود موجودی (نیازمند تصمیم مهندس جان).
- **یادداشت:** بدون کامیت/پوش؛ همگام‌سازی `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» معلق (دستی)؛ تانل عمومی همچنان ۴۰۴.

## استارت PostgreSQL میزبان و راستی‌آزمایی دوبارهٔ DB — 2026-12-08 (با تایید مهندس جان)

- **وضعیت مأموریت:** ✅ DB LIVE — تست‌های api-server **۲۷۵/۲۷۵** سبز؛ E2E **۴۹/۱۰۴** (علت: فایل‌های غایب + شکست‌های منطقی، نه قطعی DB)؛ تانل عمومی همچنان ۴۰۴
- **شواهد سبز:** کلاستر `16/main` ‏`online` روی 5432 (‏`pg_isready`: ‏`accepting connections`)؛ نقش `farakhorasan` + دیتابیس `farakhorasan_db` ساخته شد؛ ‏`drizzle-kit push` خروج ۰ — **۱۱ جدول**؛ سید خروج ۰ (**۶ ویزیتور، ۸ مشتری، ۲۰۰ کالا**)؛ پیش‌نمایش همان PID ‏۱۱۲۹۵: ‏`GET /` ‏→ ۲۰۰، ‏`/api/healthz` ‏→ ۲۰۰، ‏`auth/me` ‏→ ۴۰۱ (نه ۵۰۰).
- **E2E:** احراز هویت فقط با JWT موقت (`ephemeral-jwt` با `SESSION_SECRET` پیش‌نمایش) ممکن شد؛ **۴۱ شکست** از ۸ فایل/سند غایب با مسیر دقیق تست‌ها (`restore-db.mjs`، `verify-integrity.mjs`، `import-pilot-csv.mjs`، `pilot-kpi-report.mjs`، ‏`PERMISSION_MATRIX.md`، ‏`RELEASE_NOTES.md`، ‏`Runbook.md`، ‏`Deployment.md`)؛ **۱۴ شکست** واقعی API از جمله ‏T3-X-04 (‏Hydra ‏`Invalid UUID`)، ‏T3-X-01 (پورسانت)، ‏T4-P3 (باندل با `VITE_DEMO_MODE=true`).
- **یادداشت:** بدون کامیت/پوش؛ `CHANGELOG.md` دست نخورده؛ همگام‌سازی `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» معلق (دستی).

## راستی‌آزمایی پایلوت P0+P1 (Pilot Action Queue) — 2026-12-08

- **وضعیت مأموریت:** ⚠️ PARTIAL — تایپ‌چک، `test:libs`، بیلد و پیش‌نمایش محلی سبز؛ همهٔ مراحل وابسته به دیتابیس (DB) مسدود (BLOCKED)
- **شواهد سبز:**
  - `pnpm run typecheck` خروج ۰ (۷ از ۸ پروژه)؛ `pnpm run test:libs` خروج ۰ — **۳۵/۳۵** (‏`api-client-react` ‏۱۴، ‏`api-zod` ‏۲۱).
  - بیلد خروج ۰ (‏Vite ‏۶٫۷۵ ثانیه + ‏api-server ‏`dist/index.mjs`)؛ پیش‌نمایش یکپارچه روی پورت ۳۳۰۰ در حال اجرا (PID ‏۱۱۲۹۵): ‏`GET /` ‏→ ۲۰۰، ‏`GET /api/healthz` ‏→ ۲۰۰ `{"status":"ok"}`.
  - گیت روی `78414ca`؛ ‏pnpm ‏۱۰٫۳۴٫۹ (نسخهٔ ۱۲ مخزن را رد کرد).
- **مسدودکنندهٔ ۱ — دیتابیس:** پول ایمیج `postgres:15-alpine` با پروکسی IPv6 لیترال در سرویس کیری رفع شد، ولی **اجرای کانتینر در Kiri ممکن نیست** (‏`mount sys: Operation not permitted` — سلول بدون `CAP_SYS_ADMIN`؛ نیازمند اصلاح بالادستی یا بیلد پچ‌شده). ‏PostgreSQL 16 روی میزبان نصب شد ولی کلاستر `16/main` خاموش است و **استارت آن نیازمند تایید مهندس جان است** (تاییدیه تایم‌اوت خورد — استارت نشده). پیامد: تست‌های api-server **۱۲۸/۲۷۵** (همهٔ ۱۴۷ شکست `ECONNREFUSED 127.0.0.1:5432`؛ ۰ شکست منتسب به کد)؛ ‏E2E ‏**۰/۱۰۴** اجرا (پیش‌شرط احراز هویت: `seed-admin` ‏۴۰۴، ‏`auth/me` ‏۵۰۰).
- **مسدودکنندهٔ ۲ — تانل عمومی:** ‏`kiri share login` ناموفق (`failed to lookup address information`، ۲ تلاش)؛ `https://forooshyar.runkiri.cloud` ‏→ 404 ‏«No tunnel here». پایشگر: محلی 🟢 UP ‏(۳۷ms) / تانل 🔴 UNREACHABLE — وضعیت **DEGRADED**.
- **یادداشت:** `CHANGELOG.md` دست نخورده؛ بدون کامیت/پوش. همگام‌سازی `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» معلق (دستی).

## فاز A5 و DP: سخت‌سازی RBAC، اتوماسیون، E2E و مستندات عملیاتی — 2026-12-04

- **وضعیت مأموریت:** ✅ READY FOR PILOT (تایید `typecheck`، `test:libs` ۳۵/۳۵، `customers.test.tsx` ۹/۹ و `build`)
- **دستاوردها:**
  - سخت‌سازی RBAC و یکپارچه‌سازی نقش‌ها در بک‌اند و فرانت‌اند + سرویس اتوماسیون `AUT-F01..F03` و کدجن.
  - ایجاد تست‌های E2E در `scripts/e2e/` (Tier 1..4).
  - ایجاد مستندات `docs/10_Operations/RUNBOOK_AND_RELEASE_NOTES.md` و `PILOT_TRAINING_AND_ROI.md`.
  - **یادداشت محیطی:** تست‌های دیتابیسی `api-server` نیازمند روشن بودن سرویس Kiri (`forooshyar-pg` روی پورت `5432`) هستند.

## فاز DP: گزارش صبحگاهی زنده و داده‌های پایه پایلوت ۶ کاربره — 2026-11-29

- **وضعیت مأموریت:** ✅ VERIFIED & SYNCED
- **دستاوردهای بک‌اند (Antigravity):**
  - **گزارش صبحگاهی (`GET /api/dashboard/morning-briefing`):** پیاده‌سازی اندپوینت تجمیع سریع در `dashboard.ts` + ثبت قرارداد رسمی در `openapi.yaml` و اجرای `codegen`.
  - **داده‌های پایه پایلوت (`scripts/src/seed.ts`):** اجرای موفق بذرپاشی ۶ ویزیتور (مشهد/تهران)، ۸ مشتری GPSدار، ۲۰۰ قلم کالای FMCG و سوابق وصولی/چک.
  - **آزمون همزمانی `sync.test.ts`:** ۵/۵ تست با موفقیت پاس شدند (`401ms`).
- **دستاوردهای فرانت‌اند (Codex):**
  - **ویجت `MorningBriefing.tsx`:** ۳ کارت شاخص (وصولی سررسیدشده، پیشرفت خطی تارگت، انطباق ویزیت) + ۵ وصولی اول و پیگیری مشتری؛ ۱۷۸ تست موفق در ۲۱ فایل.

## همگام‌سازی دسته‌ای آفلاین و مانیتورینگ پایلوت (Offline Batch Sync & Pilot Watchdog) — 2026-11-29

- **وضعیت مأموریت:** ✅ LIVE & APPROVED
- **دستاوردهای بک‌اند (Antigravity Tasks 1 & 2):**
  - **پروتکل همگام‌سازی آفلاین (`POST /api/sync/batch`):** تعریف قرارداد OpenAPI و کدجن کامل کلاینت و Zod؛ پیاده‌سازی سرویس اتمیک Express 5 با قابلیت Idempotency، اعتبارسنجی خودکار سقف اعتبار مشتری، اتصال دوطرفه ویزیت و سفارش، و ثبت ممیزی تراکنشی (`SYNC_OFFLINE_VISIT` و `SYNC_OFFLINE_ORDER`). ۵ تست سبز در `sync.test.ts`.
  - **پشتیبان‌گیری خودکار دیتابیس (`scripts/backup-db.mjs`):** اسکریپت استخراج داده‌های ۱۱ جدول دیتابیس با خروجی فشرده JSON در پوشه `backups/` و چرخش فایل‌ها (نگه‌داشت ۵ نسخه آخر). پشتیبان‌گیری موفق ۲,۴۱۸ رکورد تایید شد.
  - **پایشگر سلامت تانل و سرور (`scripts/tunnel-watchdog.mjs`):** استعلام بلادرنگ وضعیت سرور محلی و تانل کیری کلاد با تایید زمان پاسخ‌دهی و وضعیت 🟢 HEALTHY.
- **دستاوردهای فرانت‌اند (Codex Stages 1 & 2):**
  - **تجربه کاربری میدانی موبایل:** هوک مانیتور وضعیت شبکه `use-network-status.ts` با نشانگر آنلاین/آفلاین در هدر، کش داده‌های مشتریان و محصولات با TanStack Query، و نوار لمسی اقدام سریع شناور.
  - **مودال پیش‌نمایش چاپ و اعتبارسنجی مالی:** پیش‌نمایش تعاملی فاکتور با سوئیچ بین رول حرارتی ۸۰mm و برگه A4، سخت‌سازی فیلدهای ریالی با نمایش تومان و کنترل سقف اعتبار در سفارش و وصولی.
  - **شواهد جامع کیفیت:** ۱۴۲+ تست موفق فرانت‌اند در ۲۰ فایل کلاینت، ۰ خطای تایپ‌چک در ۷ پکیج مونو‌ریپو و بیلد تولیدی ۱۰۰٪ موفق.

## راه‌اندازی سرور پیش‌نمایش یکپارچه و تانل کیری کلاد (Unified Fullstack Preview & Kiri Cloud Tunnel) — 2026-11-29

- **وضعیت مأموریت:** ✅ LIVE & APPROVED
- **آدرس زنده عمومی (Public Live Preview):** `https://forooshyar.runkiri.cloud`
- **دستاوردهای معماری:**
  - **ریشه‌یابی خطای Kiri (`nothing answered on localhost:5432`):** تانل قبلی روی کانتینر پایگاه داده PostgreSQL اجرا شده بود که پروتکل باینری TCP بوده و مرورگر وب امکان ارتباط با آن را نداشت.
  - **تحویل یکپارچه فرانت‌اند و بک‌اند روی یک پورت (Single-Port Fullstack Serving):** پیکربندی Express 5 در `app.ts` جهت تحویل هم‌زمان دارایی‌های استاتیک کامپایل‌شده React 19 (`artifacts/nadraan/dist/public`) و مسیریابی SPA در کنار کلیه روت‌های `/api/*`.
  - **رفع محدودیت CORS برای دامنه‌های تانل:** افزودن الگوی داینامیک `/\.runkiri\.cloud$/` به ریشه‌های مجاز (Allowed Origins).
  - **اسکریپت راه‌اندازی و کلیدهای اجرای سریع:** ایجاد [scripts/start-preview.mjs](file:///c:/Users/amirr/Documents/GitHub/forooshyar/scripts/start-preview.mjs) و فرامین `pnpm run preview:fullstack` و `pnpm run kiri:share` در [package.json](file:///c:/Users/amirr/Documents/GitHub/forooshyar/package.json).
- **شواهد تست و اعتبارسنجی:**
  - فراخوانی موفقیت‌آمیز ریشه وب (`GET /`) و دریافت سند HTML با کد وضعیت ۲۰۰ (`HTTP 200 OK`).
  - پاسخگویی موفق روت بررسی سلامت (`GET /api/healthz`) با کد وضعیت ۲۰۰.
  - بررسی کنترل ورود کاربر (`POST /api/auth/login`) و دریافت پاسخ استاندارد با محدودکننده نرخ درخواست (Rate Limiter).
  - تایپ‌چک کامل مونو‌ریپو با ۰ خطا (`pnpm run typecheck`).

## فاز A5: اصلاح واحد کالا و بسته بندی در فاکتور حرارتی (FMCG Packaging & Pack Format) — 2026-11-29

- **وضعیت مأموریت:** ✅ APPROVED (اجرای ضربتی گزینه ۱ توسط Antigravity با استثنای مصوب مهندس جان بر قفل مسیر).
- **دستاوردهای قالب‌بندی بسته بندی در فاکتور:**
  - **قرارداد OpenAPI و Codegen:** افزودن فیلدهای `pack` (واحد بسته‌بندی: کارتن، جعبه، بسته، عدد) و `unitsPerPack` (ضریب بسته بندی) به `OrderItem` و `ReturnedItem` در `openapi.yaml` و اجرای Orval Codegen.
  - **سریالایز هوشمند در بک‌اند (`orders.ts`):** استخراج خودکار مشخصات بسته‌بندی از جدول کالاها (`productsTable`) در ثبت سفارش (`POST /orders`)، بازیابی جزئیات سفارش (`GET /orders/:id`) و فهرست سفارش‌ها (`GET /orders`) همراه با اقلام مرجوعی ناوگان.
  - **فرمت‌دهی استاندارد در رابط کاربری (`OrderDetail.tsx`):** پیاده‌سازی تابع `formatItemQuantity` جهت تمایز کالای تک‌محصولی (`۱ عدد`) از کالای کارتنی/جعبه‌ای (`۱ کارتن (۲۴ عددی)` و تفکیک خرد `۱ کارتن + ۲ عدد خرد (۲۴ عددی)`).
- **شواهد جامع کیفیت:**
  - فرانت‌اند: ۱۳۴ تست موفق در ۱۷ فایل کلاینت ندران (شامل ۱۶ تست واحد اختصاصی در `OrderDetail.test.tsx`)، بیلد Vite موفق و شبیه‌سازی دقیق رول حرارتی ۸۰ میلی‌متری (عرض ۲۷۹٫۶۸px).
  - سرور: ۲۰ تست واحد و یکپارچه‌سازی سبز در `orders.test.ts`.
  - تایپ‌چک: ۰ خطا در کل ۷ پکیج مونو‌ریپو (`pnpm run typecheck`).
- **اقدام بعدی:** کامیت و ارسال به شاخه `main` با تایید مهندس جان.

## فاز A5: چاپ فاکتور تعدیل‌شده و قالب حرارتی ۸۰ میلی‌متری و رفع ۸ یافته بازبینی — 2026-11-28

- **وضعیت مأموریت:** ✅ APPROVED (تأیید متقابل دو ایجنت Antigravity و Codex بر پایه پروتکل هیدرا و اجرای کامل آزمون‌ها).
- **دستاوردهای چاپ فاکتور تعدیل‌شده و بهینه‌سازی حرارتی (`Phase A5 Thermal Printing`):**
  - **قالب چاپ حرارتی ۸۰ میلی‌متری (`OrderDetail.css` & `OrderDetail.tsx`):** چیدمان فشرده تک‌ستونه ۸۰mm، پنهان‌سازی دکمه‌ها و عناصر کنترلی در چاپ (`@media print`)، استخراج اقلام مرجوعی (`returnedItems`) و نمایش مبالغ تسویه‌شده و نهایی.
  - **اطلاعات کامل مشتری:** نمایش تلفن و آدرس مشتری در هدر رسید چاپی جهت تسهیل تحویل میدانی توسط راننده/موزع.
  - **رفع قفل چاپ و گاردریل دفاعی مالی:** چاپ در صورت تطبیق مالی (`unexplainedDiff === 0`) آزاد بوده و در صورت عدم تطبیق اقلام مرجوعی با مبلغ کل مرجوعی، هشدار ناهمگونی مالی نمایش داده می‌شود.
- **رفع کامل ۸ یافته بازبینی کدکس (`Ponytail Review Resolutions`):**
  1. *حفاظت نشست:* حذف مقدار حساس `SESSION_SECRET` از اسکریپت رزمایش بار و چرخش کلید نشست به مقدار ایمن.
  2. *ایزولاسیون تننت هیدرا:* فیلتر سخت‌گیرانه رسیدها با `tenantId` در `getRecentHydraReceipts`.
  3. *جلوگیری از دستکاری نیت:* محاسبه هش دترمینستیک SHA-256 و صدور خطای ۴۰۹ در صورت دستکاری نیت‌های ثبت‌شده.
  4. *سخت‌سازی مسیر ارجاع ریاست:* بازگرداندن ۴۰۴ برای نیت ناموجود و ۴۰۰ برای نیت‌های خارج از وضعیت `ESCALATED`، به همراه ثبت تراکنشی در `audit_logs`.
  5. *تطبیق نقش‌ها:* افزودن عناوین فارسی «ویزیتور / نماینده فروش» و «موزع / راننده» به فهرست نقش‌های مجاز گزارشات.
  6. *محاسبه پورسانت بدون تارگت:* تطبیق نرخ پایه ۲٪ و اصلاح بازه زمانی تداخل دوره‌ها در گزارشات.
  7. *تسهیم تخفیف در مرجوعی:* محاسبه قیمت موثر اقلام بر اساس نسبت کل فاکتور به جمع جزء، جلوگیری از کسر دوباره تخفیف و اعمال سقف قیمت.
  8. *کنترل هجوم هم‌زمان رزمایش:* اجرای دسته‌ای و ترتیبی سناریوهای بار جهت جلوگیری از اشباع پورت ویندوز.
- **شواهد جامع کیفیت:**
  - فرانت‌اند: ۱۴ تست اختصاصی `OrderDetail.test.tsx` پاس‌شده و بیلد تولیدی ۱۰۰٪ موفق کلاینت (`@workspace/nadraan`).
  - سرور: ۳۳ تست پاس‌شده در روت‌های مرجوعی، سفارشات و گزارشات (`@workspace/api-server`) و ۱۴ تست سبز هیدرا.
  - کتابخانه‌ها: ۳۵ تست پاس‌شده در ۴ فایل (`lib/*`).
  - تایپ‌چک: ۰ خطا در تمام ۷ پکیج مونو‌ریپو (`pnpm run typecheck`).
  - بیلد کامل: بیلد کلاینت و سرور ۱۰۰٪ موفق.
- **اقدام بعدی:** کامیت و ارسال به شاخه `main` با تایید مهندس جان.

## مانور عملیاتی میدانی و سناریوهای آزمون فشار بار (Load & Stress Rehearsal) — 2026-11-28

- **وضعیت مأموریت:** ✅ APPROVED (تأیید کامل سناریوهای مانور فشار بار میدانی و پالایش نهایی فرانت‌اند گزارشات).
- **دستاوردهای تست فشار بار و هم‌زمانی:**
  - **مانور زنده روی سرور پیش‌نمایش (`scripts/field-load-rehearsal.mjs`):** ۷۵ استعلام هم‌زمان در ۴ سناریو (سلامت سرور، گزارشات سنگین، عملیات ناوگان و شورا/سنای هیدرا) با نرخ موفقیت ۱۰۰٪ و زمان پاسخ‌دهی میانگین زیر ۳۰۰ میلی‌ثانیه برای گزارشات تحلیلی.
  - **آزمون‌های استرس سطحی پایگاه داده (`field-operations.stress.test.ts`):** اثبات ایزولاسیون تراکنشی، قفل‌های سطری (`FOR UPDATE`)، عدم منفی شدن موجودی کالا در خریدهای هم‌زمان، رعایت سقف اعتبار مشتری، عدم ثبت مضاعف اقلام مرجوعی ناوگان، و پایداری پروتکل هیدرا با سقف ۲ راند مناظره.
- **شواهد جامع کیفیت:**
  - فرانت‌اند: ۱۲۵ تست موفق در ۱۷ فایل بدون خطا (`@workspace/nadraan`).
  - سرور: ۲۶۳ تست موفق در ۲۹ فایل (`@workspace/api-server`).
  - کتابخانه‌ها: ۳۵ تست موفق در ۴ فایل (`lib/*`).
  - کل تست‌های مونو‌ریپو: ۴۲۳ تست ۱۰۰٪ سبز.
  - تایپ‌چک: ۰ خطا در تمام ۷ پکیج مونو‌ریپو (`pnpm run typecheck`).
  - بیلد تولیدی: ساخت کامل و موفق (`pnpm run build`).
- **اقدام بعدی:** کامیت و ارسال به شاخه `main` با تایید مهندس جان و ورود به فاز A5 (اتصال چاپگر حرکتی/همراه و پرینت فاکتور تعدیل‌شده).

## تکمیل و یکپارچه‌سازی پروتکل هیدرا (TASK-004) و لایه تصمیم‌گیری فاز A4 — 2026-11-28

- **وضعیت مأموریت:** ✅ APPROVED (تأیید متقابل دو ایجنت Antigravity و Codex مطابق با پروتکل هیدرا).
- **تغییرات کلیدی بک‌اند، قراردادها و فرانت‌اند:**
  - **قراردادهای OpenAPI و Codegen:** اندپوینت‌های `/hydra/*` و `/reports/*` به `openapi.yaml` اضافه شد و هوک‌های React Query کلاینت تولید گردید.
  - **موتور و کنسول هیدرا (`TASK-004`):** موتور مناظره سنا با سقف ۲ راند، فیوز قطع جریان تکراری، گارد دسترسی مدیریتی `requireHydraAdmin`، مسیر ارجاع تصمیم انسانی `POST /api/hydra/intents/:intentId/escalate` و کنسول کاربری در `artifacts/nadraan/src/pages/hydra.tsx` با ۲۲ تست فرانت و ۱۲ تست سرور سبز.
  - **لایه تصمیم‌گیری و گزارش‌های فاز A4 (`PHASE-A4`):** اندپوینت‌های `/reports/sales`، `/reports/visits` و `/reports/performance` با خروجی استاندارد اکسل (`CSV UTF-8 BOM`)، فیلتر منطقه، جلوگیری از کسر دوباره مرجوعی، فیلتر بازه زمانی عملکرد و کنترل دسترسی نقشی پیاده شد. صفحه فرانت‌اند `reports.tsx` و داشبورد عملیات با ۲۶ تست فرانت و ۷ تست سرور سبز.
- **شواهد جامع کیفیت:**
  - فرانت‌اند: ۱۲۳ تست موفق در ۱۷ فایل بدون خطا (`@workspace/nadraan`).
  - سرور: ۱۹ تست موفق در `hydra.test.ts` و `reports.test.ts` (و ۲۳۸ تست کل سرور).
  - تایپ‌چک: ۰ خطا در تمام ۷ پکیج مونو‌ریپو (`pnpm run typecheck`).
  - بیلد کامل: ۱۰۰٪ موفق و وریفای‌شده (`pnpm run build`).
  - سرور پیش‌نمایش: فعال روی پورت ۳۳۰۰ متصل به پایگاه داده کانتینری.
- **اقدام بعدی:** کامیت تغییرات به شاخه `main` با موافقت مهندس جان و همگام‌سازی ابری سند انتقال مگامن در گوگل درایو.

## ارسال به گیت‌هاب و تحویل قرارداد اقلام مرجوعی سفارش به Codex — 2026-11-28

- **ارسال تغییرات مأموریت فاز A2 به گیت‌هاب (`git push`):**
  - شاخه `pr-85-phase-a1` با کامیت `5d51c96` به مخزن گیت‌هاب (`origin/pr-85-phase-a1`) ارسال شد.
- **تحویل قرارداد فاکتور تعدیل‌شده (Adjusted Order Returned Items):**
  - فیلدهای `returnedAmount` و `returnedItems` به اسکیمای `Order` در `lib/api-spec/openapi.yaml` اضافه شد و کدجن Orval اجرا گردید.
  - اندپوینت‌های `GET /orders/:id` و `GET /orders` در `artifacts/api-server/src/routes/orders.ts` به حواله‌های مرجوعی متصل شدند.
  - سرور پیش‌نمایش پورت ۳۳۰۰ راه‌اندازی مجدد و پاسخ معتبر فیلدهای مرجوعی برای سفارش ۳ به صورت تجربی اثبات شد: `{ id: 3, total: 24, returnedAmount: 12, returnedItems: [{ qty: 1, price: 12, restock: true, productId: 1, productName: 'نستتت' }] }`.
  - تسک آماده‌سازی چاپ فاکتور تعدیل‌شده به Codex تحویل داده شد.

## تایید متقابل راند ۲ مناظره و ثبت اجماع نهایی فاز A2 و موج‌های توزیع مویرگی — 2026-11-28

- **اتمام رسمی راند دوم مناظره بین Antigravity و Codex مطابق استاندارد `HYDRA_MAX_DEBATE_ROUNDS = 2`:**
  - آزمون عملیاتی سرتاسری رابط کاربری توسط Codex بر روی سرور پیش‌نمایش (پورت ۳۳۰۰) و پایگاه داده پیش‌نمایش (پورت ۵۵۴۳۲) با موفقیت کامل اجرا شد:
    1. وصولی نقدی (۱۲ ریال) و چک (۲۵ ریال) با تایید اعتبارسنجی‌ها، ثبت و تسویه قطعی در دیتابیس (۳۷ ریال).
    2. نمایش زنده پورسانت پلکانی بر پایه ۳۷ ریال وصولی تسویه‌شده.
    3. تخصیص سفارش ۳ به راننده ۲، بارگیری ۳ کارتن، تحویل ۲ قلم و مرجوعی ۱ قلم با رد خطای مرجوعی مازاد (۴ قلم)، تسویه ۱۲ ریال مرجوعی و خروج از بارگیری فعال.
    4. دریافت خطای ۴۰۹ در تلاش برای تخصیص مجدد همان سفارش.
    5. تولید هشدار کمبود موجودی (`LOW_STOCK`) با کالای آزمایشی و فیلتر صحیح در رابط کاربری.
    6. تطبیق مستقیم پایگاه داده: سفارش ۳ مبلغ ۲۴ ریال، موجودی کالا ۹۲ عدد، مانده مشتری ۱۷۹ ریال، مرجوعی ۱۲ ریال.
  - اصلاح محافظه‌کارانه OrderDetail در رابط کاربری توسط Codex (غیرفعال‌سازی چاپ فاکتور در زمان تعدیل ناشی از مرجوعی و نمایش هشدار) مورد تایید کامل Antigravity قرار گرفت و وضعیت تسک‌های برد به `✅ APPROVED` ارتقا یافت.
  - نیازمندی ارائه جزئیات نوع‌دار اقلام مرجوعی در قرارداد جزئیات فاکتور در بک‌لاگ فنی ثبت شد.
- **شواهد جامع کیفیت و سلامت فنی مونو‌ریپو:**
  - فرانت‌اند: ۷۱ تست پاس‌شده در ۱۵ فایل کامپوننت و صفحات (`@workspace/nadraan`).
  - سرور: ۲۳۷ تست پاس‌شده در ۲۶ فایل (`@workspace/api-server`).
  - کتابخانه‌ها: ۳۵ تست پاس‌شده در ۴ فایل (`lib/*`).
  - تایپ‌چک: صفر خطا در کل ۸ پکیج مونو‌ریپو (`pnpm run typecheck`).
  - بیلد کامل پروژه: ۱۰۰٪ موفق و وریفای‌شده (`pnpm run build`).

## تأیید همگام‌سازی آنلاین درایو — 2026-11-28

- با ورود مهندس جان در مرورگر، مانع دسترسی درایو رفع شد. [سند اصلی انتقال در پوشه مگامن](https://drive.google.com/file/d/1sIzkZYkvUnkhw4XGAI9vq8YNr4t0V0bJ/view) از مسیر مدیریت نسخه‌ها به‌روز شد؛ نسخه موازی ساخته نشد.
- الحاقیه28نوامبر شامل70آزمون موفق، بررسی نوع/ساخت، وضعیت شاخه، کدهای محلی ثبت‌نشده و موانع مالی است. بازخوانی102خط و7300نویسه دقیقاً با متن آماده برابر بود و تمام متن71خطی پیشین حفظ شد. پیام بارگذاری موفق و نسخه تازه16:16 مشاهده شد.
- گزارش‌های مسدودبودن درایو در بندهای قدیمی، تاریخچه پیش از ورود هستند؛ اکنون همگام‌سازی محتوای اسناد درایو و سه سند محلی انجام شده است. تأیید بازبین، انتشار کدهای محلی و پذیرش مالی همچنان ادعا نمی‌شوند.


## ادامه اجرا و شواهد تازه — 2026-11-28

- وظیفه مستقل بعدی اجرا شد: ثبت سفارش اکنون ردیف تهی یا فیلد نامعتبر کالا/مشتری را پیش از نمایش و محاسبه رد می‌کند؛ پیام دریافت ناموفق و توقف ثبت حفظ می‌شود. فقط هوک‌ها و انواع تولیدشده مصرف شدند؛ سرور/قرارداد تغییر نکرد.
- پیش از اصلاح، چهار آزمون تازه با خرابی ردیف تهی یا نبود خطای مورد انتظار شکست خوردند. پس از اصلاح، آزمون مستقل ثبت سفارش11/11 موفق، سپس آزمون کامل70/70 در15فایل با خروج0، شروع16:10:51 و مدت204.54ثانیه گذشت. بررسی نوع خروج0؛ ساخت با حالت نمایشی خاموش خروج0 و45.64ثانیه؛ دو هشدار توضیحات وابستگی قبلی باقی است.
- ساخت محلی تازه index-Bgjo1AkN.js و index-pPqoWZeP.css است؛ اثر انگشت ورودی9c2966f47ea00f2121ee96dcb446817677264cd0ddf48a466fc3f845e2ec4e62. موتور کانتینر Kiri در دسترس نبود؛ این ساخت در پیش‌نمایش بارگذاری/بررسی عملی نشده است.
- همگام‌سازی آنلاین اسناد شاخه جاری انجام می‌شود؛ کدهای محلی تغییرکرده همه مالکان همچنان ثبت/منتشر نشده‌اند. پذیرش بازبین و رفع موانع مالی قبلی ادعا نمی‌شود.
- درایو: اتصال مستقیم نیازمند احراز هویت؛ اتصال جایگزین منابعی دارد ولی پوشه مگامن/سند انتقال پروژه یافت نشد؛ مرورگر صفحه ورود نشان داد. همگام‌سازی درایو مسدود دسترسی مقصد باقی است. اقدام لازم: ورود معتبر یا نشانی/دسترسی سند اصلی؛ نسخه موازی ساخته نشد.


## همگام‌سازی مستندات — 2026-11-28

- رابط موج‌های مصوب A2، A2.5 و A3 پیاده‌سازی و در وضعیت READY_FOR_REVIEW (آماده بازبینی) تحویل شده است؛ تأیید بازبین یا پذیرش کامل مالی ثبت نشده است.
- تغییرات شامل ویزیت مقاوم، اتصال سفارش، اعتبار مشتری، اهداف، جزئیات و چاپ، ورودی ریال، داشبورد واقعی، وصولی، ناوگان، پورسانت و هشدار است. جزئیات و تاریخچه در [سند هماهنگی](docs/09_Development/AGENT_HANDOFF.md) محفوظ است.
- آخرین شواهد اجرای مشاهده‌شده مربوط به 2026-11-25 است: 66 آزمون در15فایل موفق، بررسی نوع و ساخت خروج0. این اعداد اجرای مجدد در28نوامبر محسوب نمی‌شوند. شواهد250آزمون سرور/کتابخانه‌ها در بخش‌های قدیمی گزارش مالک سرور است و در این همگام‌سازی دوباره تأیید نشده است.
- آخرین پیش‌نمایش بررسی‌شده http://localhost:8088 با بسته index-Dbj26h-C.js و index-pPqoWZeP.css بود؛ اثر انگشت ورودی 0e2e516c4823f8e703434b5b7e465297cddbf34b81ac9cb247236e6887b2054a. وضعیت اجرای فعلی پیش‌نمایش دوباره بررسی نشده است.
- پذیرش عملی وصول/ناوگان/پورسانت/هشدار باز است: آخرین سرور پیش‌نمایش برای چهار مسیر404 داشت. کنترل اعتبار اتمیک، تطبیق مشتری وصولی/سفارش، مرجوعی نسبت به سفارش اصلی و یکسان‌سازی نقش‌ها نیازمند رسیدگی مالک سرور است؛ کنترل رابط جایگزین امنیت سرور نیست.
- درایو: اتصال نخست احراز هویت می‌خواهد؛ اتصال جایگزین در جست‌وجوی سند انتقال و پوشه مگامن نتیجه نداد. نسخه HANDOVER_SYSTEM_TRANSFER.md به‌روز/همگام اعلام نمی‌شود.
- اقدام بعدی: بازبینی مالک، رفع نیازهای سرور و همگام‌سازی پیش‌نمایش بدون بازنشانی داده، آزمون سرتاسری مالی و سپس تکمیل نسخه درایو پس از دسترسی معتبر. همگام‌سازی اسناد به معنی تأیید یا انتشار محصول نیست.


> این فایل Operational Status (وضعیت اجرایی) پروژه است. هر Agent باید قبل از شروع کار آن را بخواند و بعد از هر اقدام مهم، وضعیت خود را با **What changed / Evidence / Remaining blockers / Next action** به‌روزرسانی کند. اگر چیزی واقعاً اجرا نشده، مقدار آن `PENDING` یا `UNVERIFIED` است، نه `PASS`.

**آخرین آپدیت:** ۲۵ نوامبر ۲۰۲۶ — تکمیل کامل و تست‌شده بک‌اند و قراردادهای **موج ۱ (`Phase A2.5`)** و **موج ۲ (`Phase A3`)** پخش مویرگی (`collections`, `deliveries`, `commissions`, `alerts` + سخت‌سازی سفارش/انبار/ویزیت/دفترکل) با **۲۵۰ تست سبز در کل مونو‌ریپو** (`۱۸۰` api-server + `۳۵` nadraan + `۳۵` libs) و تحویل هوک‌های React Query v5 به Codex

**به‌روزرسانی ۱۰ دسامبر ۲۰۲۶ (PR-B، مستندات):** جدول §6 با واقعیت همسو شد (A1 فریز، A2 فعال، A3 آمادهٔ بازبینی، A4 تکمیل، A5 و Design Partner آمادهٔ پایلوت) و وضعیت بخش PR-1 در بالای فایل از «بدون مرج؛ در انتظار تایید» به «مرج‌شده در main (a06442a، ‏PR #101)» اصلاح شد. بدنهٔ تاریخی §1 تا §9 دست نخورده باقی مانده است.

---

## 1. خلاصه اجرایی

پروژه در وضعیت **Phase A2.5 & A3 Backend Complete & Verified (250/250 Green) / A2.5 & A3 UI READY_FOR_REVIEW — runtime financial acceptance pending** قرار دارد.

1. **موج اول — تکمیل عملیات پخش مویرگی (`Phase A2.5`):**
   - ارتقای اسکیمای دیتابیس و OpenAPI برای قیمت تمام‌شده (`costPrice`)، تعداد در کارتن (`unitsPerPack`)، حداقل موجودی (`minStock`)، منطقه جغرافیایی مشتری و ویزیتور (`zone`, `assignedZone`)، تخفیف، اشانتیون (`isBonus`) و روش پرداخت سفارش.
   - بازگشت اتمیک موجودی انبار هنگام لغو یا حذف سفارش (`adjustOrderStock` در `lib/inventory.ts`)، مسدودسازی مشتری دارای چک برگشتی، ایزولاسیون داده‌های ویزیتور (`orders` و `visits`)، محدودسازی تغییر سقف اعتبار/مانده بدهی به مدیران/مالی، تطبیق اجباری مشتری سفارش با ویزیت، و محاسبه سود ناخالص/کسری موجودی/چک برگشتی در داشبورد.

2. **موج دوم — چرخه مالی، توزیع ناوگان، پورسانت و هشدارهای هوشمند (`Phase A3`):**
   - ایجاد جداول و ماژول وصولی مطالبات و چک صیادی (`collectionsTable` با دفتر کل قطعی بدهی مشتری `syncCustomerBalance`)، ماژول توزیع ناوگان و لیست بارگیری کارتن‌محور با تسویه مرجوعی جزئی (`deliveriesTable`)، محاسبه پورسانت پلکانی بر پایه وصولی تسویه‌شده (`commissions.ts`)، و مرکز ۴گانه هشدارهای صبحگاهی مبتنی بر فکت دیتابیس (`alerts.ts`).
   - اصلاح تنظیم `orval.config.ts` (`query.version: 5`)، همگام‌سازی `demo-mock.ts` و پاس شدن کامل **۲۵۰ تست در ۴۱ فایل مونو‌ریپو** بدون خطا.

3. **زیرساخت تارگت‌ها و ویزیت‌های فاز A2 (`A2-TASK-01..07`):**
   - تایپ‌چک کامل ۳۵ تست رابط کاربری Codex در `artifacts/nadraan` + هوک‌های تایپ‌شده ویزیت‌ها و تارگت‌ها بر روی دیتابیس کانتینری Kiri تایید شدند.



---

## 2. آنچه اجرا/تکمیل شده است

### A0 — Engineering Foundation

| آیتم | وضعیت | توضیح |
|---|---|---|
| Repository / Branch / PR policy | DONE | Governance و AGENTS موجود |
| Modular Monolith boundaries | DONE | Package boundaries و Architecture Graph ثبت شده |
| PostgreSQL + Drizzle baseline | DONE | Stack authoritative |
| Authentication foundation | DONE | Foundation موجود |
| API/Error conventions | DONE | در baseline ثبت شده |
| Audit minimum | DONE | Foundation موجود |
| Structured logging / Request ID | DONE | Pino + request context |
| Health / Readiness | DONE | Endpointها موجود |
| Seed foundation | DONE | Seed artifact موجود |
| CI minimum | DONE | PR validation workflow موجود |
| Docker Compose | DONE | db/api/web تعریف شده |
| API Dockerfile | DONE | موجود |
| Web Dockerfile | DONE | موجود |
| Backup script | DONE | موجود |
| Restore script | DONE | موجود |
| Sprint 0 Verify script | DONE | موجود، ولی پوشش Gate کامل نیست |

### Checkpoint 1.6

**APPROVED & FROZEN**

MVP Scope، Cut Line، Domain/API/DB/UX baselines و 11 Epic / 32 Feature متعهد شده‌اند.

---

## 3. Gateهای باقی‌مانده برای Checkpoint 1.7

| ID | Gate | Status | Evidence مورد نیاز | Owner |
|---|---|---|---|---|
| GATE-1.7-01 | Frontend production build | PENDING | build موفق روی Target Environment | DevOps + Frontend |
| GATE-1.7-02 | Docker Compose build/up | PENDING | compose runtime واقعی | DevOps |
| GATE-1.7-03 | Backend tests inside container | PENDING | test output داخل container | QA + Backend + DevOps |
| GATE-1.7-04 | Host Health/Readiness | PENDING | curl/browser/PowerShell evidence از Host | DevOps + QA |
| GATE-1.7-05 | PostgreSQL backup | PENDING | backup artifact واقعی | DevOps |
| GATE-1.7-06 | PostgreSQL restore | PENDING | restore + integrity assertion | DevOps + QA |
| GATE-1.7-07 | Seed Admin login | PENDING | login واقعی موفق | Backend + QA |
| GATE-1.7-08 | Admin password rotation | PENDING | new password PASS / old password FAIL | Backend + QA |

**Gate Rule:** وجود Script یا کد، Evidence اجرای واقعی نیست.

---

## 4. مشکلات و تناقضات باقی‌مانده

### BLOCKER-01 — Target Environment هنوز Verify نشده

محیط هدف Windows + Docker Desktop باید واقعاً اجرا شود. این مهم‌ترین Blocker فعلی است.

### BLOCKER-02 — `Verify-Sprint0.ps1` پوشش کامل Gate را ندارد

Script فعلی Health/Readiness و Backend test را بررسی می‌کند، اما Login، Password Rotation و Backup/Restore را به‌صورت مستقل به‌عنوان Assertion کامل Verify نمی‌کند.

**تصمیم:** قبل از Freeze نهایی 1.7، Verification باید با Evidence مستقل تکمیل شود. اگر لازم شد Script اصلاح شود، فقط برای Gate Verification و بدون افزودن Feature محصولی.

### BLOCKER-03 — Soft-delete روی DB واقعی هنوز باید اثبات شود

Code/Schema شامل `deleted_at` است، اما وضعیت Target/Dev DB واقعی فقط با اتصال واقعی و query read-only قابل اثبات است.

### DOC-01 — برخی گزارش‌های تاریخی stale هستند

`ISSUES_AND_IMPROVEMENTS.md` بخش‌هایی دارد که Docker/Compose و Scriptهای Sprint 0 را missing گزارش می‌کند، در حالی که Repository فعلی آن‌ها را دارد. این سند باید به‌عنوان Historical Audit تفسیر شود، نه Current State.

### DOC-02 — عبارت تاریخی `Alembic: PASS`

Stack رسمی Drizzle است. عبارت Alembic در بعضی گزارش‌های قدیمی Evidence معتبر Checkpoint 1.7 محسوب نمی‌شود.

---

## 5. Roadmap اجرایی ۳۰ روزه

### Phase S0 — Target Environment Verification
**Frozen / Historical baseline**

هدف: تبدیل Foundation Release Candidate به Engineering Foundation Verified.

خروجی: ۸ Gate پاس + Evidence ثبت‌شده + Checkpoint 1.7 Frozen.

### Phase A1 — Operational Foundation | Days 4–10

- AUTH-F01..F03
- SET-F01..F03
- PRD-F01..F03
- CUS-F01..F03

Exit Gate: login، settings، product، customer و audit minimum به‌صورت عملیاتی.

### Phase A2 — Sales & Field Core | Days 11–18

- ORD-F01..F03
- TAR-F01..F02
- VIS-F01..F03

Exit Gate: Sales Rep Check-in → Customer → Order → Visit/Order Link → Target Achievement End-to-End.

### Phase A3 — Performance, Cash & Automation | Days 19–24

- KPI-F01..F03
- COM-F01..F03
- COL-F01..F03
- ALT-F01..ALT-F03
- AUT-F01..AUT-F03

Exit Gate: KPI/Commission traceable، Collections تا ثبت پرداخت، و Alert/Automation logged باشد.

### Phase A4 — Decision Layer | Days 25–27

- DASH-F01..F03
- REP-F01..F03

Exit Gate: Dashboard/Reports عملیاتی با RBAC.

### Phase A5 — Stabilization | Days 28–30

- Critical/High bug fixes
- Permission review
- Backup/Restore final verification
- Data integrity checks
- Mobile/Desktop smoke test
- Release notes
- Runbook
- Controlled demo

### Phase DP — Design Partner Pilot

بعد از MVP Release:

- یک سازمان
- حداکثر ۶ کاربر میدانی
- فرآیند راه‌اندازی
- مهاجرت داده اولیه
- آموزش
- Dashboard
- KPI قبل/بعد
- ROI measurement

هدف: اثبات Customer Value، نه صرفاً تحویل نرم‌افزار.

---

## 6. وضعیت فازها

| Phase | Status | Next Transition |
|---|---|---|
| 1.6 MVP Delivery Ready | FROZEN | — |
| S0 Target Verification | FROZEN | — |
| 1.7 Engineering Foundation Ready | FROZEN | — |
| A1 Operational Foundation | FROZEN | — |
| A2 Sales Core | ACTIVE | تکمیل Exit Gate و ورود به پایلوت |
| A3 Performance & Cash | READY FOR REVIEW | پذیرش مالی زمان اجرا و تایید بازبین در انتظار است |
| A4 Decision Layer | DONE | — |
| A5 Stabilization | READY FOR PILOT | پایلوت Design Partner |
| Design Partner | READY FOR PILOT | اجرای پایلوت (یک سازمان، حداکثر ۶ کاربر میدانی) |

---

## 7. Agent Ownership و قرارداد وضعیت

| Agent | مالکیت اصلی | در S0 چه می‌کند؟ |
|---|---|---|
| PM | Scope / milestone / prioritization | Gate tracking و جلوگیری از scope creep |
| BA | Business rules / acceptance | تعریف assertionهای کسب‌وکاری لازم |
| UX | flows / usability | فعلاً فقط در صورت blocker |
| System Architect | architecture / ADR | جلوگیری از تغییر معماری بدون ADR |
| Backend | API / domain / persistence | رفع blockerهای Auth/DB در صورت اثبات نیاز |
| Frontend | UI / integration | production build و blockerهای build |
| QA | testing / acceptance | طراحی و اجرای acceptance evidence |
| DevOps | environment / Docker / backup | مالک اصلی S0 execution |
| AI Architect | AI governance | خارج از S0 مگر task مصوب |

### قرارداد اجباری هر Agent

پس از هر Task مهم، این چهار مورد را در `PROJECT_STATUS.md` ثبت کند:

```text
What changed:
Evidence:
Remaining blockers:
Next action:
```

اگر Task فقط بررسی بوده است، هیچ کدی به‌عنوان Completed اعلام نشود.
اگر تست اجرا نشده است، `UNVERIFIED` ثبت شود.
اگر محیط واقعی در دسترس نبوده است، `TARGET ENVIRONMENT NOT VERIFIED` ثبت شود.

---

## 8. قوانین پیشرفت

1. فقط یک Workstream فعال.
2. تا Freeze شدن 1.7 هیچ Feature محصولی شروع نمی‌شود.
3. Feature جدید پیش‌فرض `POST_MVP_CANDIDATE` است.
4. Scope Review فقط برای حذف/کوچک‌سازی.
5. هر تغییر معماری نیازمند ADR.
6. Working Software و Evidence بر تعداد سند مقدم است.
7. هیچ Agent مجاز نیست وضعیت را بدون Evidence از `PENDING/UNVERIFIED` به `PASS/DONE` تبدیل کند.
8. بعد از هر Merge مهم، Graph و وضعیت پروژه باید بازبینی شوند.

---

## 9. Next Action — تنها اقدام فعال

**A1 — Operational Foundation**

ترتیب پیشنهادی:

```text
1. Preflight Windows/Docker/Node/pnpm
2. Frontend production build
3. Docker Compose build
4. Docker Compose up
5. Backend tests inside container
6. Host Health + Readiness
7. PostgreSQL backup
8. PostgreSQL restore + integrity assertion
9. Seed Admin login
10. Admin password rotation
11. Soft-delete DB read-only verification
12. Evidence capture
13. Update PROJECT_STATE / PROJECT_STATUS
14. Freeze Checkpoint 1.7 only if all gates PASS
```

What changed: تکمیل و استقرار بک‌اند و قراردادهای OpenAPI/Zod/React-Query برای موج ۱ (`Phase A2.5`: قیمت تمام‌شده، کارتن، منطقه، تخفیف، اشانتیون، بازگشت خودکار موجودی در لغو/حذف سفارش، ایزولاسیون ویزیت/سفارش، گارد سقف اعتبار/چک برگشتی، سود ناخالص داشبورد) و موج ۲ (`Phase A3`: وصولی و چک صیادی، توزیع ناوگان و لیست بارگیری، پورسانت پلکانی روی وصولی تسویه‌شده و ۴ هشدار زنده) به همراه پذیرش `ADR-012` و ارتقای `demo-mock.ts`.

Evidence: تایپ‌چک کامل با ۰ خطا در هر ۸ پروژه (`pnpm run typecheck`)، ۱۴ تست سبز در `api-client-react`، ۲۱ تست سبز در `api-zod`، ۱۸۰ تست سبز در `api-server` (۲۶ فایل با `--fileParallelism=false` روی Kiri)، و ۳۵ تست سبز در `nadraan` (۱۱ فایل) — مجموعاً ۲۵۰ تست سبز در ۴۱ فایل.

Remaining blockers: در سمت بک‌اند بلاکری وجود ندارد؛ تنها ساخت و تکمیل صفحات جدید UI (`وصولی‌ها`, `توزیع و بارگیری`, `پورسانت`, `هشدارها` و فرم‌های تخفیف/اشانتیون/قیمت خرید) بر عهده VSCode Codex باقی مانده است.

Next action: اجرای پرامپت UI موج اول و دوم توسط Codex روی `artifacts/nadraan/**` و پس از آن پیاده‌سازی موتور اجرایی `TASK-004` (Hydra ACP Dispatcher).
