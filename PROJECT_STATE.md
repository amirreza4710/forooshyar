# PROJECT_STATE.md

## رفع پنهان‌شدن دکمه ادامه سبد خرید زیر ناوبری پایین موبایل — 2026-12-10

- **وضعیت مأموریت:** ✅ آماده بازبینی (بدون مرج) — دکمه ادامه هر ۴ مرحله ثبت سفارش روی موبایل بالای ناوبری پایین + safe-area می‌نشیند (`bottom-[calc(4rem+env(safe-area-inset-bottom))]`) و با `z-50` روی نوار نقاشی می‌شود؛ `pb` موبایل پوسته مرحله ۲۴ → ۲۸؛ ۳ تست رگرسیون تازه در `StickyOrderCTA.test.tsx`.
- **راستی‌آزمایی:** تایپ‌چک ریشه سبز؛ بیلد nadraan سبز (۹٫۷۲ ثانیه)؛ فرانت‌اند کامل ‏۲۴۸/۲۴۸‏ سبز (۲۹ فایل)؛ قانون `bottom:calc(4rem + env(safe-area-inset-bottom))` در CSS بیلدشده تایید شد؛ اسکریپت انحراف مستندات محلی سبز. چک ۳۹۰px واقعی و وریفای زنده روی گوشی واقعی بعد از مرج هنوز لازم است؛ ران CI اجرا نشده — دروازه نهایی = CI.
- **یادداشت:** `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» دست نخورده است (جدایی جزیره‌ها)؛ قوس بالای دکمه + ناوبری تا وقتی CTA دیده می‌شود زیر آن می‌رود (آیکون/برچسب دیده و قابل‌کلیک می‌مانند).

## فرانت‌اند پنل دولوپر (فاز ۱، PR-2) — 2026-12-10

- **وضعیت مأموریت:** ✅ آماده بازبینی (بدون مرج) — ۴ صفحه زیر `/dev-admin` (نمای کلی، سازمان‌ها، کاربران، خطاها/ممیزی) روی بک‌اند PR #110؛ قرارداد OpenAPI + codegen؛ بدون لینک سایدبار؛ گیت واقعی سمت سرور (403 به‌صورت کارت دسترسی غیرمجاز).
- **راستی‌آزمایی:** تایپ‌چک ریشه سبز؛ بیلد nadraan سبز (۷٫۹۹ ثانیه)؛ فرانت‌اند کامل ۲۴۳/۲۴۳ سبز (۲۸ فایل) — ۱۰ تست تازه `dev-admin.test.tsx` + ۳ تست تازه `permissions.test.ts`؛ اسکریپت انحراف مستندات محلی سبز. تست دستی زنده روی Gerdoo و ران CI اجرا نشده — دروازه نهایی = CI.
- **یادداشت:** نسخه/SHA تا ست‌نشدن `GIT_SHA`/`BUILD_TIME` «نامشخص» است؛ GMV به‌ازای هر سازمان و «آخرین ورود» در API فاز ۱ نیست و ساخته نشده‌اند (فاز ۲). `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» دست نخورده باقی مانده است.

## ورود نمایشی دمو + لندینگ طبق دیزاین‌سیستم و اسکرول‌محور — 2026-12-10

- **وضعیت مأموریت:** ✅ آماده بازبینی (بدون مرج) — دکمه «ورود نمایشی» + راهنمای حساب‌ها فقط در حالت نمایشی (`login.tsx` + تست‌های تازه)؛ لندینگ طبق توکن‌های light اپ (radius ‏.5rem‏، سایه‌ها، کارت‌های `bg-card`/`rounded-xl`/`shadow-lg`)؛ هیروی سه‌بعدی Three.js به دستور قطعی مهندس جان حذف و با صحنه SVG موضوعی (انبار → مسیر تحویل → فروشگاه، کامیون با اسکرول) جایگزین شد؛ اسکرول‌محور (نشانگر پیشرفت، reveal با `in-view` + `animation-timeline: view()` با fallback، parallax هیرو).
- **راستی‌آزمایی:** تایپ‌چک ریشه سبز؛ بیلد nadraan سبز؛ فرانت‌اند کامل سبز (‏`login.test.tsx` ‏۸/۸)؛ سرو استاتیک لندینگ + `curl` همه 200؛ اسکریپت انحراف مستندات محلی سبز. ران سبز CI و تست دستی زنده پس از مرج/دیپلوی هنوز لازم است.
- **یادداشت:** `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» دست نخورده است (جدایی جزیره‌ها)؛ `graphify-out/GRAPH_REPORT.md` (stale از ژوئیهٔ ۲۰۲۶) دست نخورده باقی مانده است.

## پاپ‌آپ انتخاب سازمان در ورود + رفع refresh (login-org-picker) — 2026-12-10

- **وضعیت مأموریت:** ✅ آماده بازبینی (بدون مرج) — پاپ‌آپ انتخاب سازمان بعد از ورود (همیشه وقتی >۱ عضویت تاییدشده؛ تک‌سازمان مستقیم؛ بدون سازمان پیام صریح + خروج)؛ قرارداد `logoUrl` در login/my-orgs/refresh؛ رفع refresh (ذخیره refresh token، retry یک‌باره روی 401، حفظ سازمان انتخاب‌شده)؛ حذف دکمه‌های ورود سریع؛ قفل «تایید فقط توسط توسعه‌دهنده» پیاده نشد — طراحی در `PROJECT_STATUS.md` ثبت شد (نیاز به مرج PR #109 و #110).
- **راستی‌آزمایی:** تایپ‌چک ریشه سبز؛ بیلد nadraan سبز (۹٫۱۶ ثانیه)؛ `auth.test.ts` ‏۱۶/۱۶، `login.test.tsx` ‏۶/۶، `custom-fetch.test.ts` ‏۱۳/۱۳، فرانت‌اند کامل ‏۲۱۰/۲۱۰، ‏`test:libs` ‏۳۸/۳۸. تست‌های DB-backed روی این VM اجرا نشد (پورت 5432 بسته) — دروازه نهایی = CI.
- **یادداشت:** دیف بدون کد generated حدود ۷۱۴ خط است (۳۴۰ خط تست) — بالای راهنمای ~۳۰۰ خط، چون هر ۴ مورد در همین یک PR خواسته شد. `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» همچنان معلق (دستی)؛ `graphify-out/GRAPH_REPORT.md` (stale از ژوئیهٔ ۲۰۲۶) دست نخورده باقی مانده است.

## بازطراحی README و همسوسازی مستندات (PR-B) — 2026-12-10

- **وضعیت مأموریت:** ✅ مستندات صرفاً — بنر README فارسی‌محور با بج‌های shields.io (وضعیت CI، ‏MIT، پشته) و لینک دموی زندهٔ Gerdoo؛ حذف ارجاع به `forooshyar-core` و Coolify و `TASK-004` به‌عنوان کار جاری؛ اصلاح تناقض §6 در `PROJECT_STATUS.md` (A1 فریز، A2 فعال، A3/A4 تکمیل، A5 و Design Partner آمادهٔ پایلوت) و وضعیت PR-1 از «بدون مرج» به «مرج‌شده (a06442a، ‏PR #101)»؛ ورودهای فشردهٔ CHANGELOG برای PRهای #93 تا #101؛ همسوسازی `docs/README.md`، ‏Roadmap و `AGENT_HANDOFF.md` با واقعیت جاری؛ ساخت دو فایل حافظهٔ گمشده (`.agents/memory/drizzle-execute.md`، ‏`nadraan-auth.md`).
- **یادداشت:** طبق قانون zero-docs-drift، نسخهٔ `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» هم باید همگام می‌شد؛ همگام‌سازی درایو در این محیط ممکن نیست (دسترسی معلق) و در توضیح PR صریحاً اعلام شده است. `graphify-out/GRAPH_REPORT.md` (stale از ژوئیهٔ ۲۰۲۶) دست نخورده باقی مانده است.
- **بدون تغییر کد:** هیچ فایل کد/اسکیما/وابستگی تغییر نکرد؛ `pnpm run typecheck` اجرا نشد (فقط مستندات).

## تکمیل E2E و یکسان‌سازی sync/batch (تایید مهندس جان) — 2026-12-08

- **وضعیت مأموریت:** ✅ E2E **۱۰۴/۱۰۴** (از ۱۰۲/۱۰۴) — Tier 1: ‏۴۵/۴۵، Tier 2: ‏۴۵/۴۵، Tier 3: ‏۹/۹، Tier 4: ‏۵/۵؛ خروجی JSON در `/tmp/e2e-run6.json` (اجرای میانی run5 با ۷۴/۱۰۴ فقط به‌خاطر محیط بود: ‏`DATABASE_URL` در اجرای رانر تنظیم نشده بود و `SEED_ADMIN_USERNAME` با کاربر پایلوت تداخل داشت — هر دو رفع شد و run6 روی دیتابیس تازه سیدشده انجام شد)؛ روش احراز هویت: `dev-seed-admin-login`.
- **تست‌های api-server:** **۲۷۹/۲۷۹** سبز، ۳۰ فایل (۲۷۸ پایه + ۱ تست چک برگشتی در سینک)؛ تایپ‌چک خروج ۰.
- **T2-F5-03 — اصلاح تست:** تست دیگر یتیم نمی‌سازد؛ assert می‌کند که FK ‏`orders_visit_id_visits_id_fk` ‏UPDATE با `visitId=99999999` را با خطای 23503 رد می‌کند، سفارش بدون تغییر می‌ماند و `verify-integrity.mjs` با خروج ۰ پاس می‌شود. FK دست نخورده؛ بررسی یتیم در `verify-integrity` همچنان به‌عنوان دفاع عمقی باقی است.
- **T3-X-04 — اصلاح تست:** ‏`intentId` حالا `crypto.randomUUID()` است (به‌جای `uniqueTag("HYDRA")`)؛ اسکیمای `HydraIntentSchema` (‏`z.string().uuid()`) و OpenAPI دست نخورده‌اند.
- **یکسان‌سازی sync/batch (رفتار قدیم → جدید):** سقف اعتبار (`CREDIT_LIMIT_EXCEEDED`) و چک برگشتی (`BOUNCED_CHECK`) دیگر کل بچ را با ۴۰۰ رد نمی‌کنند؛ مثل کمبود موجودی، فقط همان سفارش داخل `SAVEPOINT` برگردانده شده و با `actionTaken: FLAGGED_FOR_MANAGER_REVIEW` و کد دلیل در `reason` به `conflicts[]` می‌رود و بقیهٔ بچ با ۲۰۰ ادامه می‌یابد. پیاده‌سازی: `assertCustomerEligibleForOrder` در `lib/ledger.ts` حالا روی خطاهایش `code` می‌گذارد (`CUSTOMER_NOT_FOUND` / `BOUNCED_CHECK` / `CREDIT_LIMIT_EXCEEDED`) — رفتار `POST /orders` تغییر نکرده (فقط `status`/`message` را می‌خواند)؛ `sync.ts` بررسی احراز شرایط را در `try/catch` جدا گرفت. تست واحدی قفل‌شدهٔ «بدون شکستن بچ» بازنویسی شد (انتظار ۲۰۰ + ۱ سفارش همگام‌شده + ۱ تعارض با `CREDIT_LIMIT_EXCEEDED`) و تست جدید چک برگشتی اضافه شد. متن پاسخ ۲۰۰ در `openapi.yaml` به‌روز شد (بدون تغییر اسکیما — کدجن لازم نبود)؛ هیچ تست، تیر E2E یا کد فرانت‌اند دیگری به رفتار ۴۰۰ قبلی وابسته نبود.
- **رفع اشکال محیط اجرای E2E:** ‏`SEED_ADMIN_USERNAME` در `/tmp/preview-env.txt` از `امیررضا` به `admin` تغییر کرد — چون روت `dev-seed` رمز کاربر هم‌نام را بازنویسی می‌کرد و لاگین پایلوت T4-P1 را ۴۰۱ می‌کرد؛ حالا ادمین CEO جدا ساخته می‌شود و کاربران سیدشده دست نخورده‌اند. اجرای E2E باید با `DATABASE_URL` تنظیم‌شده انجام شود (اسکریپت‌های فرزند بدون آن با خطا خارج می‌شوند).
- **رفع اشکال restore-db:** ‏`node scripts/restore-db.mjs --seed` مستقیم کار نمی‌کند (ایمپورت سورس TypeScript ‏`@workspace/db` زیر `node` ساده با `ERR_UNSUPPORTED_DIR_IMPORT` می‌افتد)؛ اجرای درست با `tsx` است — اسکریپت `restore` به `scripts/package.json` اضافه و سربرگ `restore-db.mjs` اصلاح شد.
- **پیش‌نمایش:** api-server بازسازی و پیش‌نمایش با همان env ری‌استارت شد (PID ‏۳۳۹۵۰، پورت ۳۳۰۰)؛ `GET /` ‏→ ۲۰۰، `/api/healthz` ‏→ ۲۰۰، لاگین پایلوت سارا ۲۰۰.
- **یادداشت:** بدون کامیت/پوش؛ `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» همچنان معلق (دستی)؛ تانل عمومی همچنان ۴۰۴؛ دیتابیس بعد از اجرای run6 دادهٔ تست دارد و پیش از اجرای دوبارهٔ E2E باید با `restore --seed` تازه شود.

## رفع شکست‌های E2E (تایید مهندس جان) — 2026-12-08

- **وضعیت مأموریت:** ✅ E2E ‏**۱۰۲/۱۰۴** (از ‏۴۹/۱۰۴) — Tier 1: ‏۴۵/۴۵، Tier 2: ‏۴۴/۴۵، Tier 3: ‏۸/۹، Tier 4: ‏۵/۵. خروجی JSON در `/tmp/e2e-run4.json`؛ روش احراز هویت E2E در این اجرا: `dev-seed-admin-login` (ادمین با `POST /api/dev/seed-admin` + هدر `x-seed-token` ساخته شد).
- **تست‌های api-server:** **۲۷۸/۲۷۸** سبز، ۳۰ فایل (۲۷۵ پایه + ۲ تست ۴۰۳ گزارش فروش + ۱ تست تعارض موجودی در سینک)؛ تایپ‌چک خروج ۰.
- **دستهٔ (الف) — ۸ فایل/سند ساخته شد:** `scripts/restore-db.mjs` (بازگردانی اسنپ‌شات تراکنشی با اعتبارسنجی شمارش + `--seed`؛ راندتریپ اسنپ‌شات دقیق: ۱۳۳۳ رکورد)، `scripts/verify-integrity.mjs` (موجودی منفی، تراز سفارش، مانده مشتری، مرجوعی تحویل، ۱۲ بررسی یتیم FK؛ هر ۴ دستکاری آزمایشی را گرفت)، `scripts/import-pilot-csv.mjs` (پارسر RFC-4180، ارقام فارسی/عربی، اعتبارسنجی کل فایل پیش از درج، idempotent)، `scripts/pilot-kpi-report.mjs` (KPI زنده + JSON/Markdown؛ مبناها همیشه `PENDING_PARTNER_DATA`)، `docs/09_Development/PERMISSION_MATRIX.md`، `docs/00_Project/RELEASE_NOTES.md`، `docs/09_Development/Runbook.md`، `docs/09_Development/Deployment.md` (مثال `DATABASE_URL` بدون رمز — الگوی `:password@` حذف شد چون تست T1-F6-05 آن را نشت رمز می‌شمرد).
- **دستهٔ (ب) — اصلاحات بک‌اند/هارنس:** `reports.ts`: راننده و انباردار روی `GET /api/reports/sales` ‏۴۰۳ می‌گیرند (T2-F2-05)؛ `commissions.ts`: وصولی تسویه‌شده به صاحب سفارش نسبت داده می‌شود نه ثبت‌کننده (T3-X-01)؛ `sync.ts`: سفارش با کمبود موجودی در `sync/batch` به‌جای ۴۰۹ کل بچ، داخل `SAVEPOINT` به `conflicts[]` می‌رود و بقیهٔ بچ با ۲۰۰ ادامه می‌یابد (T2-F1-02)؛ `lib/db/src/index.ts`: بازصدور `sql` از drizzle-orm؛ `scripts/e2e/lib/helpers.mjs`: اسنیپت‌های DB حالا زیر `artifacts/api-server/.e2e-snippets/` نوشته می‌شوند تا `@workspace/db` و `drizzle-orm` هر دو حل شوند (سیم‌لینک `@workspace/db` در `node_modules` ریشه خراب است)؛ `scripts/e2e/lib/client.mjs`: ‏`bootstrapCeoClient` هدر `x-seed-token` را از env می‌فرستد؛ `scripts/backup-db.mjs`: بدون `DATABASE_URL` با خطا خارج می‌شود (قبلاً اسنپ‌شات خالی می‌ساخت).
- **پیش‌نمایش:** nadraan با `VITE_DEMO_MODE=false` بازسازی شد (`forooshyar_demo_token` از باندل حذف شد — T4-P3)؛ api-server بازسازی و پیش‌نمایش با `SEED_TOKEN` + `SEED_ADMIN_*` ری‌استارت شد؛ `GET /` ‏→ ۲۰۰، `/api/healthz` ‏→ ۲۰۰.
- **۲ شکست باقی‌مانده — تعارض تست با مشخصات/زیرساخت، عمداً باز گذاشته شد:** T2-F5-03 — تست با `UPDATE orders SET visit_id=99999999` یتیم می‌سازد ولی FK ‏`orders_visit_id_visits_id_fk` در DB جلوی آن را می‌گیرد (یتیم شدن از اساس غیرممکن است)؛ T3-X-04 — تست Hydra شناسهٔ غیر UUID می‌فرستد ولی `HydraIntentSchema` و OpenAPI ‏`intentId` را UUID می‌خواهند.
- **تصمیم محصولی معلق (نیازمند مهندس جان):** در `sync/batch`، سقف اعتبار/چک برگشتی هنوز کل بچ را با ۴۰۰ رد می‌کند، در حالی که کمبود موجودی حالا فقط همان سفارش را به `conflicts[]` می‌فرستد؛ تست واحدی `sync.test.ts` رفتار ۴۰۰ را قفل کرده (نام تست «بدون شکستن بچ» با بدنه‌اش ناسازگار است). یکسان‌سازی این دو رفتار تغییر رفتاریِ visible برای پایلوت است.
- **یادداشت:** بدون کامیت/پوش؛ `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» همچنان معلق (دستی)؛ تانل عمومی همچنان ۴۰۴.

## استارت PostgreSQL میزبان و راستی‌آزمایی دوبارهٔ DB — 2026-12-08 (با تایید مهندس جان)

- **وضعیت مأموریت:** ✅ DB LIVE — کلاستر `16/main` استارت شد؛ تست‌های api-server کامل سبز (**۲۷۵/۲۷۵**)؛ E2E هنوز قرمز (**۴۹/۱۰۴**) — علت، فایل‌های غایب و شکست‌های منطقی، نه قطعی DB
- **استارت کلاستر:** `pg_ctlcluster 16 main start` — خروج ۰؛ `pg_lsclusters`: ‏`16/main` ‏`online` روی 5432؛ ‏`pg_isready -h 127.0.0.1 -p 5432`: ‏`accepting connections`.
- **نقش و دیتابیس:** نقش `farakhorasan` با رمز پیش‌فرض مخزن + دیتابیس `farakhorasan_db` با مالک همان نقش ساخته شد (هر دو `CREATE` با خروج ۰)؛ ‏`psql -U farakhorasan -d farakhorasan_db -c 'SELECT 1'` ‏→ ۱.
- **اسکیما (Schema):** ‏`DATABASE_URL=...@127.0.0.1:5432/farakhorasan_db pnpm --filter @workspace/db push` (‏`drizzle-kit push`) — خروج ۰، ‏`Changes applied`؛ **۱۱ جدول**: ‏`audit_logs, collections, customers, deliveries, orders, products, refresh_tokens, settings, targets, users, visits`.
- **سید (Seed):** ‏`pnpm --filter @workspace/scripts seed` — خروج ۰: «۶ ویزیتور، ۸ مشتری GPSدار، ۲۰۰ کالا»؛ تایید با شمارش SQL: ‏`users=6, customers=8, products=200, visits=6, orders=0`.
- **پیش‌نمایش:** بدون ری‌استارت — همان پروسس (PID ‏۱۱۲۹۵، پورت ۳۳۰۰)؛ ‏`GET /` ‏→ ۲۰۰، ‏`GET /api/healthz` ‏→ ۲۰۰ `{"status":"ok"}`؛ روت‌های DB دیگر ۵۰۰ نمی‌دهند: ‏`GET /api/auth/me` ‏→ ۴۰۱ `Unauthorized`، لاگین با رمز اشتباه → ۴۰۱.
- **تست‌های api-server:** ‏`pnpm --filter @workspace/api-server test` — خروج ۰؛ **۲۷۵/۲۷۵ سبز، ۳۰ فایل** (مدت ۵۵٫۳ ثانیه)؛ هر ۱۴۷ شکست `ECONNREFUSED` قبلی رفع شد. نویز لاگ: ‏`TypeError` در لاگ `change-password` از تست منفی با دیتابیس موک (mock) است و فایل مربوطه پاس شد.
- **E2E:** بدون سکرت، خروج ۲ — پیش‌شرط احراز هویت: ‏`POST /api/dev/seed-admin` ‏→ ۴۰۴ (چون `SEED_TOKEN` تنظیم نشده و روت بدون آن ۴۰۴ می‌دهد). با JWT موقت (‏`ephemeral-jwt` با `SESSION_SECRET` پیش‌نمایش از `scripts/start-preview.mjs`) اجرا شد — خروج ۱؛ **۴۹/۱۰۴** (‏Tier 1: ‏۲۵/۴۵، ‏Tier 2: ‏۱۹/۴۵، ‏Tier 3: ‏۳/۹، ‏Tier 4: ‏۲/۵). اعداد از اجرای ثبت‌شدهٔ دوم بعد از سید دوباره (خروجی JSON در `/tmp/e2e-run2.json`).
- **E2E — دستهٔ (الف) ۴۱ شکست، فایل/سند غایب:** ‏۸ مسیر با نام دقیق موردانتظار تست‌ها در مخزن نیست: ‏`scripts/restore-db.mjs`، ‏`scripts/verify-integrity.mjs`، ‏`scripts/import-pilot-csv.mjs`، ‏`scripts/pilot-kpi-report.mjs`، ‏`docs/09_Development/PERMISSION_MATRIX.md`، ‏`docs/00_Project/RELEASE_NOTES.md`، ‏`docs/09_Development/Runbook.md`، ‏`docs/09_Development/Deployment.md` (همه با `ls` تایید شد: MISSING). بخشی از محتوا با نام دیگر هست: ‏`docs/10_Operations/RUNBOOK_AND_RELEASE_NOTES.md` و `PILOT_TRAINING_AND_ROI.md`. شناسه‌ها: ‏T1-F4-03/05، F5-01/02، F6-01..05، F7-01..05، F8-03، F9-01..05؛ ‏T2-F4-01..04، F5-01/02/04/05، F6-01..05، F7-01..05، F9-02/04/05.
- **E2E — دستهٔ (ب) ۱۴ شکست واقعی API/منطق:** ‏T2-F1-02، T2-F2-05 (راننده باید روی گزارش فروش ۴۰۳ بگیرد)، T2-F4-05، T2-F8-05، T2-F9-03، T3-X-01 (پورسانت وصولی‌های تسویه‌شده)، T3-X-03، T3-X-04 (‏Hydra: ‏`Invalid UUID`، ‏۴۰۰ به‌جای ۲۰۰)، T3-X-07، T3-X-08، T3-X-09، T4-P2، T4-P3 (باندل زنده با `VITE_DEMO_MODE=true` ساخته شده — پیش‌فرض `vite.config.ts` ‏`"true"` است)، T4-P5.
- **تانل و پایشگر:** ‏`https://forooshyar.runkiri.cloud` همچنان ۴۰۴ (ریشه و `/api/healthz`)؛ ‏`node scripts/tunnel-watchdog.mjs` خروج ۰ — محلی 🟢 UP ‏(۳۲ms، ‏uptime ‏~۱۵۴۰ ثانیه) / تانل 🔴 UNREACHABLE — **DEGRADED**.
- **یادداشت:** بدون کامیت/پوش؛ `CHANGELOG.md` دست نخورده؛ همگام‌سازی `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» همچنان معلق (دستی). اجرای تست‌های api-server پنج کاربر تستی (`test_*`) در جدول `users` ساخت. مسیر Kiri برای DB همچنان مسدود ساختاری است و دیگر تلاش نشد.
- **اقدام بعدی:** رفع ۸ فایل/سند غایب یا اصلاح مسیرهای موردانتظار E2E + بررسی ۱۴ شکست API؛ سپس اجرای دوبارهٔ E2E روی دیتابیس تازه سیدشده؛ تانل عمومی همچنان نیازمند ورود به `kiri share` است.

## راستی‌آزمایی پایلوت P0+P1 (Pilot Action Queue) — 2026-12-08

- **وضعیت مأموریت:** ⚠️ PARTIAL — تایپ‌چک، `test:libs`، بیلد و پیش‌نمایش محلی سبز؛ همهٔ مراحل وابسته به دیتابیس (DB) مسدود (BLOCKED)
- **همگام‌سازی گیت (Git):** `git pull --ff-only` از `9ed027f` به `78414ca` (‏«chore: ignore local backups directory in gitignore»)؛ درخت کاری تمیز.
- **pnpm:** نسخهٔ ۱۰٫۳۴٫۹ نصب شد (بوت‌استرپ با `npm install -g pnpm@10`)؛ نسخهٔ ۱۲٫۲۶٫۰ مخزن را رد کرد چون فیلد `pnpm.overrides` در `package.json` دیگر خوانده نمی‌شود (همان overrides در `pnpm-workspace.yaml` تکرار شده؛ لاک‌فایل نسخه ۹٫۰).
- **Kiri — رفع انسداد پول (Pull):** باینری `kiri 0.3.2` در `/usr/bin/kiri`، سرویس فعال، `kiri doctor` همه سبز. خطای DNS پول با افزودن پروکسی به سرویس کیری رفع شد (`/etc/systemd/system/kiri.service.d/proxy.conf`، دسترسی ۶۰۰): پروکسی با نام‌هاست تایم‌اوت خورد، با آدرس IPv6 لیترال `[fd8b:4f84:7d32:99::1]:3128` موفق شد. ایمیج `postgres:15-alpine` پول شد (digest ‏`sha256:4d19eae3dfa404d597863062ea78fcf2874839e43ea13b5e04716d57aa081c2c`) و `hello-world` هم پول شد.
- **Kiri — اجرای کانتینر مسدود (ساختاری):** هیچ کانتینری بالا نمی‌آید؛ خطا: `mount .../rootfs: Invalid argument` و `mount: mount sys: Operation not permitted (os error 1)` — سلول در user namespace نگاشت‌شده اجرا می‌شود و `CAP_SYS_ADMIN` ندارد؛ Kiri 0.3.2 راه جایگزین ندارد؛ رفع آن نیازمند اصلاح بالادستی یا بیلد پچ‌شده است (تصمیم معلق). کانتینر `forooshyar-db-1` ساخته شد ولی استارت نخورد؛ پورت 5432 بسته است.
- **PostgreSQL میزبان (Host) — نیازمند تایید:** ‏PostgreSQL 16 ‏(16.16) با `apt` نصب شد؛ کلاستر `16/main` روی پورت 5432 موجود ولی **خاموش (down)** است (شروع خودکار توسط `policy-rc.d` رد شد). ⚠️ تاییدیهٔ این مسیر در مهلت پاسخ داده نشد (تایم‌اوت)؛ کلاستر استارت نشده و دیتابیس `farakhorasan_db` ساخته نشده است — ادامهٔ این مسیر فقط با تایید صریح مهندس جان.
- **تایپ‌چک:** `pnpm run typecheck` — خروج ۰ (‏`tsc --build` + ‏api-server/nadraan/scripts؛ ۷ از ۸ پروژه).
- **تست‌های lib:** ‏`pnpm run test:libs` — خروج ۰؛ **۳۵/۳۵** سبز (‏`api-client-react` ‏۱۴، ‏`api-zod` ‏۲۱).
- **تست‌های api-server:** خروج ۱؛ **۱۲۸ موفق / ۱۴۷ ناموفق (۲۷۵)**؛ فایل‌ها ۱۴ موفق / ۱۶ ناموفق (۳۰). هر ۱۴۷ شکست، اتصال به DB است: `connect ECONNREFUSED 127.0.0.1:5432` (‏۱۴۹ مورد `Caused by: ECONNREFUSED`)؛ تنها AssertionError ‏(hydra.test.ts:173 ‏، ۵۰۰ به‌جای ۲۰۰) اثر جانبی قطعی DB است؛ خطاهای TypeError در `challenger.stress.test.ts` نویزِ لاگِ تست‌های منفیِ عمدی در فایلِ موفق (۱۱/۱۱) هستند. **۰ شکستِ منتسب به کد.**
- **E2E:** ‏`--dry-run` خروج ۰؛ **۱۰۴ تست ثبت‌شده** (Tier 1..4). اجرای واقعی خروج ۲؛ **۰/۱۰۴ اجرا شد** — پیش‌شرط احراز هویت ناموفق: `POST /api/dev/seed-admin` ‏→ 404؛ با `SESSION_SECRET` پیش‌نمایش، JWT موقت ساخته شد ولی `GET /api/auth/me` ‏→ 500 (قطعی DB). مسدود به DB.
- **بیلد:** ‏`pnpm run build` خروج ۰ (‏Vite ‏۶٫۷۵ ثانیه؛ ‏`index.html` ‏۱٫۵۳ kB، ‏JS ‏۷۹۷٫۶۷ kB) + بیلد api-server خروج ۰ (`dist/index.mjs` ساخته شد).
- **پیش‌نمایش یکپارچه:** در حال اجرا (PID ‏۱۱۲۹۵، پورت ۳۳۰۰) با `DATABASE_URL=postgresql://farakhorasan:****@127.0.0.1:5432/farakhorasan_db` (نه IP قدیمی WSL)؛ ‏`GET /` ‏→ ۲۰۰ (‏HTML، حدود ۱۲ms)؛ ‏`GET /api/healthz` ‏→ ۲۰۰ `{"status":"ok"}` (حدود ۵ms). روت‌های نیازمند DB ‏۵۰۰ می‌دهند.
- **تانل کیری کلاد:** مسدود — ورود انجام نشده؛ `kiri share login` با خطای `failed to lookup address information: Try again` ناموفق شد (۲ تلاش)؛ ‏`kiri share 3300 --name forooshyar` خروج ۱ (`not signed in`)؛ آدرس عمومی `https://forooshyar.runkiri.cloud` ‏→ 404 ‏«No tunnel here».
- **پایشگر تانل:** `node scripts/tunnel-watchdog.mjs` خروج ۰ — سرور محلی ‏🟢 UP ‏(۳۷ms، ‏uptime ‏۸۱ ثانیه)؛ تانل ‏🔴 UNREACHABLE ‏(HTTP 404)؛ وضعیت: **DEGRADED**.
- **اقدام بعدی (مسدودکننده‌ها):** ۱) تایید مهندس جان برای استارت کلاستر PostgreSQL میزبان و ساخت `farakhorasan_db` (یا تصمیم دربارهٔ اصلاح Kiri) → سپس اجرای دوبارهٔ تست‌های DB، ‏E2E و سید دیتا؛ ۲) ورود به `kiri share` (نیازمند مرورگر/تعامل کاربر) برای تانل عمومی. ‏`CHANGELOG.md` دست نخورده (فقط راستی‌آزمایی، بدون تغییر کد)؛ بدون کامیت/پوش. همگام‌سازی `HANDOVER_SYSTEM_TRANSFER.md` در درایو «مگامن» انجام نشده (بدون Drive MCP در این محیط) — همگام‌سازی دستی معلق است.

## فاز A5 و DP: سخت‌سازی RBAC، اتوماسیون، E2E و مستندات عملیاتی — 2026-12-04

- **وضعیت مأموریت:** ✅ READY FOR PILOT
- **تغییرات:** سخت‌سازی RBAC و اتوماسیون `AUT-F01..F03` (`services/automation.ts`، `routes/automation.ts`، `openapi.yaml`، `permissions.ts`)، تست‌های E2E در `scripts/e2e/`، و مستندات `RUNBOOK_AND_RELEASE_NOTES.md` و `PILOT_TRAINING_AND_ROI.md`.
- **راستی‌آزمایی:** `pnpm run typecheck` (۰ خطا)، `pnpm run test:libs` (۳۵/۳۵ سبز)، `customers.test.tsx` (۹/۹ سبز)، `pnpm run build` (موفق).

## فاز DP: گزارش صبحگاهی زنده و داده‌های پایه پایلوت ۶ کاربره — 2026-11-29

- **وضعیت مأموریت:** ✅ VERIFIED & SYNCED
- **بک‌اند و زیرساخت:**
  - اندپوینت `GET /api/dashboard/morning-briefing` در `dashboard.ts` پیاده‌سازی و در `openapi.yaml` + `codegen` ثبت شد.
  - فایل `.env` با `DATABASE_URL` کانتینر `forooshyar-pg` تنظیم و `scripts/src/seed.ts` (۶ ویزیتور، ۸ مشتری GPSدار، ۲۰۰ کالای FMCG) با موفقیت اجرا شد.
  - `sync.test.ts` با ۵/۵ تست سبز (`401ms`) تایید شد.
- **فرانت‌اند (Codex):**
  - ویجت `MorningBriefing.tsx` در داشبورد با ۱۷۸ تست موفق در ۲۱ فایل تایید شد.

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
  - **ریشه‌یابی خطای Kiri (`nothing answered on localhost:5432`):** تانل قبلی روی کانتینر دیتابیس PostgreSQL اجرا شده بود که پروتکل باینری TCP بوده و مرورگر وب امکان ارتباط با آن را نداشت.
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


این فایل حافظه کوتاه‌مدت و نقطه شروع مخزن است. هر انسان یا Agent باید پیش از بارگذاری اسناد عمیق‌تر، این فایل را بخواند. این فایل وضعیت اجرایی را نگه می‌دارد، نه صرفاً برنامه آینده را.

## Current State

- **Project:** Forooshyar Plus
- **Market Position:** Sales & Distribution Operating Platform with Field Operations and Automation
- **Internal Vision:** Domain-Driven Business Operating Platform
- **Architecture:** Modular Monolith با Bounded Contextهای روشن
- **Authoritative Stack:** React 19, Vite, Express 5, PostgreSQL, Drizzle ORM, OpenAPI
- **Current Official Checkpoint:** **A1 — Operational Foundation (Approved & Frozen)**
- **Next Checkpoint:** **A2 — Sales & Field Core**
- **Current Workstream:** Phase A2.5 & Phase A3 Backend Complete + Audited (250/250 Green Tests); Frontend Wave 1/2 READY_FOR_REVIEW; financial runtime acceptance blocked
- **MVP Scope:** Frozen (Expanded via `ADR-012` for Capillary Distribution Wave 1 & 2)
- **MVP Backlog:** 14 Epic و 41 Feature متعهد (ADR-010) + Wave 1/2 Capillary Distribution (`ADR-012`)
- **Frozen v2.4 baseline:** 11 Epic و 32 Feature
- **Status:** PHASE A2.5/A3 BACKEND GREEN (API + DB + Codegen + Demo Mock Verified; UI READY_FOR_REVIEW; runtime financial verification pending)
- **A1 Acceptance Criteria:** `docs/01_PRD/A1-Acceptance-Criteria.md` (هر ۱۲ فیچر + Audit Enabler کامل، ۱۰۰٪ پاس و فریز شدند)

## Execution Rule

Checkpoint A1 is Frozen. Development for Phase A2 can proceed.

فقط **یک Workstream اجرایی** در هر لحظه فعال است. هر Agent قبل از شروع کار باید این فایل را بخواند و پس از پایان هر اقدام مهم، وضعیت، Evidence، Blocker و Next Action را در همین فایل و در صورت لزوم `PROJECT_STATUS.md` ثبت کند.

## Governance Gate — Platform / Module / Multi-tenancy

- **Platform boundary:** `Farakhorasan Platform`
- **Sales module:** `Forooshyar Plus`
- **Relationship:** `Farakhorasan Platform → Forooshyar Plus module`
- **Multi-tenancy:** اجباری به‌عنوان زیرساخت معماری؛ یک قابلیت اختیاری Post-MVP محسوب نمی‌شود.
- **بازاردان:** در وضعیت فعلی یک مفهوم/پوسته آینده پلتفرم است و **Feature اجرایی MVP نیست**.
- **بازارک:** نام سابق/منبع قابلیت‌های عملیات میدانی و اتوماسیون در فروشیار پلاس است، نه محصول مستقل.
- **Implementation gate:** شروع کدنویسی مربوط به multi-tenancy، platform shell، بازاردان یا هر تغییر architecture-impacting فقط پس از ADR پذیرفته‌شده + Scope Review + Acceptance Criteria مجاز است.
- این تغییرات در این PR فقط مستندسازی شده‌اند و **هیچ تغییر schema/API/UI/dependency/deployment** را مجاز نمی‌کنند.

## Completed / Frozen Phases

### Checkpoint 1.6 — MVP Delivery Ready
**Status: APPROVED & FROZEN**

- Business و Product Foundation
- Product Constitution و تصمیم‌های تجاری/معماری پذیرفته‌شده
- Domain، API، Database و UX baselines
- MVP 30-Day Scope
- Feature Admission Audit
- MVP Backlog و Cut Line
- Repository/Architecture baseline
- Modular Monolith package boundaries
- Authentication foundation
- Audit minimum
- API/Error conventions
- Structured logging و Request ID
- Health/Readiness endpoints
- Seed foundation
- CI definition
- Backup/Restore scripts
- Sprint 1 board / Feature IDs

### Sprint 0 — Target Environment Verification
**Status: APPROVED & FROZEN**

Artifacts موجود در Repository شامل Docker Compose، Dockerfileهای API/Web و اسکریپت‌های PowerShell مربوط به Initialize، Backup، Restore و Verify هستند. این وجود به‌تنهایی Evidence اجرای واقعی محسوب نمی‌شود.

## Sprint 0 Verification Evidence

**Status: ALL GATES PASS — verified on the target environment**

- **Environment:** Windows 10.0.26100 + Docker Desktop (Docker 29.8.0، Compose v5.5.1)، Node v24.12.0 روی Host و node 22.23.3 داخل container، pnpm 11.21.0
- **Date:** 2026-09-29
- **Sequence:** `Initialize-Farakhorasan.ps1` → `Backup-Database.ps1` → `Restore-Database.ps1` → `Verify-Sprint0.ps1`
- **Result:** هر ۸ گیت + `GATE-1.7-06.5` + `GATE-1.7-06.6` + `DB-CHECK` با PASS و خروج با کد 0

| Gate | Status | Evidence |
|---|---|---|
| GATE-1.7-01 Frontend production build | PASS | `pnpm --filter @workspace/nadraan run build` → build موفق و تولید `dist/public/assets/index-*.js` و `.css`؛ همان build داخل ایمیج `web` نیز اجرا شد |
| GATE-1.7-02 Docker Compose build/up | PASS | `docker compose build` → ایمیج‌های `forooshyar-api` و `forooshyar-web` ساخته شدند؛ `docker compose up` → `db` healthy، `api` healthy، `web` Up |
| GATE-1.7-03 Backend tests inside container | PASS با اخطار | اجرای واقعی stage `tester` با `DATABASE_URL` کانتینر → `Test Files 9 passed (9)`، `Tests 46 passed (46)`. ⚠️ این گیت در کانتینر **شکننده** است: در ۳ از ۱۰ اجرا یک تست به‌دلیل تایماوت hook شکست می‌خورد. جزئیات در بخش Current Gaps |
| GATE-1.7-04 Host Health/Readiness | PASS | `GET /api/healthz` → 200 و `GET /api/readyz` → 200 (شامل اتصال واقعی به PostgreSQL) |
| GATE-1.7-05 PostgreSQL backup | PASS | تولید artifact قابل شناسایی `backups/farakhorasan_20260929-*.dump` با `pg_dump -F c` |
| GATE-1.7-06 PostgreSQL restore | PASS | `DROP DATABASE` → `CREATE DATABASE` → `pg_restore` بدون خطا؛ جداول `users`، `customers`، `products`، `orders`، `refresh_tokens` و ستون `deleted_at` موجودند |
| GATE-1.7-07 Seed Admin login | PASS | `POST /api/dev/seed-admin` → 200/201 و `POST /api/auth/login` با Admin seed شده توکن معتبر برگرداند |
| GATE-1.7-08 Admin password rotation | PASS | تغییر رمز، ورود موفق با رمز جدید، و **رد شدن رمز قبلی با 401** |
| GATE-1.7-06.5 Drizzle schema sync | PASS | `pnpm --filter @workspace/db run push` بعد از restore → `No changes detected` |
| DB-CHECK soft-delete columns | PASS | `information_schema.columns` برای `users/customers/products/orders` ستون `deleted_at` را تأیید کرد |

### Residual limitations

- Backup/Restore روی دیتابیسی تقریباً خالی (schema-only، حجم dump حدود ۸۵۷ بایت) اجرا شد. صحت **Schema** تأیید شده است، اما صحت‌سنجی محتوا و حجم داده تجاری انجام نشده و باید پس از ورود دادهٔ واقعی تکرار شود.
- عبور گیت‌ها پیش از این ممکن نبود؛ در همین اجرا هفت نقص واقعی کشف و رفع شد. جزئیات در کامیت‌های `e49b70d`، `2b7073e`، `4850588`، `27e6576`، `7ee0fcd` و در `CHANGELOG.md`.
- **تصحیح علت crash:** توقف کانتینر API **فقط** از مسیر نادرست فایل worker در runner stage بود (`/app/dist` در برابر مسیر پخته‌شده `/app/artifacts/api-server/dist`). اعتبارسنجی `ERR_ERL_KEY_GEN_IPV6` در `express-rate-limit` فقط لاگ می‌شود و کشنده نبود؛ اصلاح `ipKeyGenerator` یک سخت‌سازی امنیتی مستقل (جلوگیری از دورزدن محدودیت ورود با IPv6) است، نه رفع crash.
- اسکریپت‌های Sprint 0 پیش از این اجرا نیز «توخالی» بودند: `GATE-1.7-03` فقط ایمیج می‌ساخت و تست‌ها را اجرا نمی‌کرد، و گیت رمز عبور با رمزی کار می‌کرد که خود اسکریپت محلی می‌ساخت، نه رمز واقعی container. هر دو اصلاح شده‌اند.

## Current Gaps / Blockers

### OPEN-1 — شکنندگی سوئیت API داخل کانتینر (GATE-1.7-03)

- **Status:** OPEN — پذیرفته‌شده و مستند، نه رفع‌شده
- **Symptom:** در محیط کانتینر، به‌طور متناوب یک تست با `Test timed out` یا `Hook timed out` شکست می‌خورد؛ هرگز خطای assertion نیست و تست شکست‌خورده در هر اجرا تغییر می‌کند.
- **Measured:** کانتینر ۳ شکست در ۱۰ اجرا (و ۱ در ۵، ۲ در ۵ در اندازه‌گیری‌های جداگانه)؛ هاست ۹ اجرای متوالی بدون هیچ شکست.
- **Scope:** فقط اجرای تست **داخل** کانتینر (گیت ۳ اسکریپت Sprint 0). هاست و CI از آن اثر نمی‌گیرند، چون CI تست‌ها را روی runner میزبان با سرویس PostgreSQL اجرا می‌کند، نه داخل ایمیج اپ.
- **Fixed along the way:** حذف `pool.end()` از `afterAll` دو فایل تست (pool مشترک module-level بود)، ایمن‌سازی مدیریت `process.env` در تست تازه، و بالا بردن سقف تایماوت از ۵s به ۱۵s برای سوئیت integration در کانتینر.
- **Ruled out:** موازی‌سازی فایل‌ها — با `--no-file-parallelism` هم ۲ از ۵ اجرا شکست خورد.
- **Unresolved:** علت قطعی مشخص نشده؛ آزمون بعدی، instrument کردن رویدادهای `pool` (connect/acquire/release) و نمونه‌برداری `pg_locks` / `pg_stat_activity` در لحظهٔ استال است.
- **Decision:** timebox شد و به‌عنوان نقص باز ثبت شد؛ A1 با گیت‌های هاست و CI جلو می‌رود.

## Known Repository / Documentation Inconsistencies

- برخی گزارش‌های قدیمی مانند `ISSUES_AND_IMPROVEMENTS.md` وضعیت Docker/Compose و اسکریپت‌های Sprint 0 را ناقص گزارش می‌کنند؛ وضعیت فعلی Repository وجود این artifacts را نشان می‌دهد. این گزارش‌ها باید هنگام استفاده به‌عنوان historical evidence در نظر گرفته شوند، نه Current State.
- در برخی اسناد قدیمی عبارت `Alembic: PASS` وجود دارد، در حالی که Stack رسمی و authoritative پروژه PostgreSQL + Drizzle ORM است. این عبارت نباید به‌عنوان Evidence فعلی Checkpoint 1.7 استفاده شود.
- وضعیت Soft Delete در Code/Schema تعریف شده است، اما اثبات وضعیت DB واقعی Target Environment بخشی از Verification محیط هدف است و نباید از روی Code به‌تنهایی فرض شود. (اکنون در `DB-CHECK` تأیید شده است.)
- بستهٔ `docs/00_Project/governance-v2.4/` یک snapshot تاریخی تاریخ‌دار (2026-08-04) است و هنوز «Checkpoint 1.6 / 1.7 CANDIDATE (BLOCKED)» را نشان می‌دهد. مرجع وضعیت فعلی فقط `PROJECT_STATE.md` است؛ این بسته نباید به‌عنوان وضعیت جاری خوانده شود.

## Execution Roadmap

```text
1.6 Frozen
  ↓
S0 — Target Environment Verification
  ↓
1.7 Freeze
  ↓
A1 — Operational Foundation
     AUTH-F01..F03 / SET-F01..F03 / PRD-F01..F03 / CUS-F01..F03
     معیار پذیرش: docs/01_PRD/A1-Acceptance-Criteria.md
  ↓
A2 — Sales & Field Core
     ORD-F01..F03 / TAR-F01..F02 / VIS-F01..F03
  ↓
A3 — Performance, Cash & Automation
     KPI-F01..F03 / COM-F01..F03 / COL-F01..F03 / ALT-F01..F03 / AUT-F01..F03
  ↓
A4 — Decision Layer
     DASH-F01..F03 / REP-F01..REP-F03
  ↓
A5 — Stabilization
  ↓
MVP Demo / Release
  ↓
Design Partner Pilot
```

## Phase Gates

| Phase | Gate | وضعیت فعلی | شرط عبور |
|---|---|---|---|
| 1.6 | MVP Delivery Ready | FROZEN | قبلاً تأیید شده |
| S0 | Target Environment Verification | FROZEN | هر ۸ Gate با Evidence |
| 1.7 | Engineering Foundation Ready | FROZEN | Gateهای S0 پاس شوند |
| A1 | Operational Foundation | FROZEN | 12 Feature + Audit Enabler (پاس کامل) |
| A2 | Sales & Field Core | READY | 8 Feature + Visit → Order E2E |
| A3 | Performance, Cash & Automation | NOT STARTED | 15 Feature + traceability |
| A4 | Decision Layer | NOT STARTED | Dashboard/Report operational |
| A5 | Stabilization | NOT STARTED | Critical/High صفر یا accepted |
| DP | Design Partner | NOT STARTED | MVP release + controlled pilot |

## Agent Execution Protocol

هر Agent باید:

1. `PROJECT_STATE.md` را بخواند.
2. `AGENTS.md` و اسناد حاکم را طبق ترتیب canonical بخواند.
3. فقط Task مربوط به Workstream فعال را اجرا کند.
4. قبل از تغییر کد، وضعیت Gate قبلی را بررسی کند.
5. هیچ Feature جدیدی را خارج از Cut Line شروع نکند.
6. پس از هر کار مهم، `PROJECT_STATE.md` و در صورت نیاز `PROJECT_STATUS.md` را به‌روزرسانی کند.
7. برای هر تغییر، این چهار مورد را ثبت کند: **What changed / Evidence / Remaining blockers / Next action**.
8. اگر چیزی اجرا نشده، آن را `PENDING` یا `UNVERIFIED` بنویسد، نه `PASS`.
9. اگر Blocker کشف شد، Forward Progress را متوقف و Blocker را ثبت کند.
10. تغییر معماری را بدون ADR انجام ندهد.
11. برای multi-tenancy، platform shell یا بازاردان، قبل از کدنویسی وجود ADR پذیرفته‌شده و Scope Review را بررسی کند.

## Agent Ownership

- **PM Agent:** Scope، milestone، prioritization، phase status
- **BA Agent:** Business rules، constraints، acceptance criteria
- **UX Agent:** User journeys، flows، usability
- **System Architect:** Boundaries، architecture، ADR consistency
- **Backend Agent:** API، domain logic، persistence
- **Frontend Agent:** UI، state، frontend integration
- **QA Agent:** Test strategy، regression، acceptance gates
- **DevOps Agent:** Docker، CI/CD، environment، backup/restore، observability
- **AI Architect Agent:** AI boundaries و governance؛ فقط در scope مصوب

## Mandatory Next Action

**فقط Target Environment Verification اجرا شود.** توسعه Sprint 1 تا Freeze شدن 1.7 متوقف است.

اجرای محیط هدف باید شامل این توالی باشد:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\Initialize-Farakhorasan.ps1
.\scripts\Backup-Database.ps1
$LatestBackup = Get-ChildItem .\backups\*.dump | Sort-Object LastWriteTime -Descending | Select-Object -First 1
.\scripts\Restore-Database.ps1 -BackupFile $LatestBackup.FullName
.\scripts\Verify-Sprint0.ps1
```

**توجه:** خروجی این Scriptها باید به‌صورت Evidence ثبت شود و صرفاً پیام موفقیت Script ملاک Pass نیست. مخصوصاً Login، Password Rotation و Restore باید با Assertion مستقل تأیید شوند.

## What Is Frozen

- Business و Product Foundation
- Product Constitution و تصمیم‌های تجاری/معماری پذیرفته‌شده
- Domain، API، Database و UX baselines
- MVP 30-Day Scope
- Feature Admission Audit
- MVP Backlog و Cut Line
- Checkpoint 1.6
- Checkpoint 1.7

## Explicitly Outside MVP

- Billing Engine و Automated Rating/Invoice/Reconciliation
- Message Broker و Transactional Outbox
- Partner Portal و Delegated Tenant Access UI
- Automated Partner Commission/Payout
- Marketplace
- Microservices decomposition
- Autonomous AI Agents
- بازاردان executable shell

## Architecture / Technical Context

Per ADR-0001, the implemented and authoritative repository stack is **React 19, Vite, Express 5, PostgreSQL, Drizzle ORM, and OpenAPI**. No migration, merge, replacement, or stack substitution is approved at this time. Agents must treat the current repository implementation and current governance docs as authoritative. Any future stack change must go through a Decision Record and update all governance documents together.

## Agent Loading Strategy

1. `PROJECT_STATE.md`
2. `AGENTS.md`
3. `README.md`
4. `docs/00_Project/governance-v2.4/README.md`
5. `docs/00_Project/Roadmap.md`
6. `docs/README.md`

## Anti-Perfectionism Rule

- فقط یک Workstream اجرایی فعال باشد.
- Feature جدید پیش‌فرض Post-MVP است.
- Scope Review برای حذف و کوچک‌سازی است، نه افزودن.
- Design فقط برای Sprint جاری تولید می‌شود.
- پیشرفت با Working Software و Demo سنجیده می‌شود، نه تعداد سند.

## Operations Note

GitHub Actions PR validation (`.github/workflows/ai-pr-check.yml`) و baseline معماری (`ARCHITECTURE_GRAPH.md`) در Repository ثبت شده‌اند.

## Checkpoint 1.7 Status Update
What changed: Frontend Vite build zero-config fallback applied. Pino unhandled exception test logs filtered for <500 status codes. Checkpoint 1.7 has officially passed and frozen.
Evidence: Verified frontend production build successfully works headless without manual ENVs, typecheck passes across all workspaces.
Remaining blockers: None.
Next action: Proceed to Phase A1 Operational Foundation.

## Recent Actions
- Two defects found while reading the A1 codebase were closed: (a) `orders.code` still used the count-based generator that A1 had already replaced for products/customers, and `orders.code` had no uniqueness constraint — it now derives from the row id and is unique, with regression tests for reuse-after-hard-delete and DB-level uniqueness; (b) `GET /api/notifications` was reachable without a token (verified live: `200` anonymous vs `401` for `/products`), so both notification endpoints are now behind `requireAuth` and the stream no longer takes the token from the URL.
- Evidence: `pnpm run typecheck` PASS، `pnpm run build` PASS، API suite **63/63 در 12 فایل** روی هاست PASS، `db push` قید `orders_code_unique` را ساخت، و روی استک بازسازی‌شده: `login 200`، `GET /api/notifications` بدون توکن `401` و با توکن `200`، استریم با هدر فریم `__history__` فرستاد، سفارش نمونه `ORD-9192` (= 9000 + id) دریافت کرد (ردیف‌های آزمایشی پس از بررسی حذف شدند).
- Demo Mode implemented for GitHub Pages deployment using a frontend mock interceptor (VITE_DEMO_MODE=true) and namespaced local storage session keys.
- ADR-010 پذیرفته شد: قابلیت‌های بازارک در فروشیار پلاس ادغام شدند. Field Operations، Operational Alerts و Automation به Backlog فعال افزوده شدند؛ هیچ تغییر schema/API/UI/dependency/deployment در این اقدام انجام نشده است.
- ADR-011 پذیرفته شد: نام رسمی محصول به «فروشیار پلاس / Forooshyar Plus» تغییر یافت؛ نام‌های فنی و remote فعلی بدون تغییر باقی می‌مانند.
- **Phase A1 UI/UX Redesign & Operational Admin Center (Active Milestone)**:
  - بازطراحی رابط و تجربه کاربری در ۳ بریک‌پوینت (دسکتاپ، تبلت، موبایل) بر اساس ۵ استاندارد برتر پخش مویرگی FMCG.
  - پیاده‌سازی مرکز فرماندهی عملیات و پایپ‌لاین زنده ۴ مرحله‌ای توزیع در `dashboard.tsx`.
  - تبدیل صفحه تیم به پنل مدیریت جامع با ۳ بخش: مدیریت کاربران و نقش‌های سازمانی مویرگی، تنظیمات پیشوندها و قوانین سقف اعتبار (`/api/settings`)، و لاگ زنده رویدادهای امنیتی (`/api/audit-logs`).
  - رفع کامل نقص نمایش Base64 تصاویر کالا، رفع اختلال بازخوانی مشتری در دراپ‌داون سفارش با اصلاح کلید کش React Query، افزودن دکمه نمایش/پنهان‌سازی رمز و اعتبارسنجی فارسی فیلدها.
  - Evidence: `pnpm run typecheck` با کد 0 و بدون خطا، `pnpm run build` با کد 0، آزمون‌های API با نتیجه **۱۵۲ از ۱۵۲ پاس (۱۰۰٪)**، و استقرار موفق روی کانتینرهای Docker در حال اجرا (`forooshyar-web-1` روی پورت 80 و `forooshyar-api-1` روی پورت 3000).
- **RBAC & Organizational Hierarchy Restructuring (Active Milestone)**:
  - بازآرایی سلسله‌مراتب دسترسی و نقش‌های سازمانی بر پایه مدل مویرگی FMCG ایران با محوریت «مدیر عامل» در رأس ساختار (سطح ۱):
    ۱. مدیر عامل (CEO / بالاترین اختیار مدیریتی، مالی، تنظیمات و لاگ)
    ۲. مدیر فروش (نظارت کلان بر تیم فروش، سفارشات و مشتریان)
    ۳. سرپرست فروش (مدیریت نمایندگان و ویزیتورهای حوزه)
    ۴. حسابدار / مدیر مالی (تایید مالی فاکتورها و اعتبارسنجی)
    ۵. انباردار (مدیریت موجودی کالا و حواله خروج)
    ۶. ویزیتور / نماینده فروش (ثبت سفارش، ثبت مشتری و کاتالوگ)
    ۷. موزع / راننده (تحویل بار و توزیع میدانی)
  - اعمال گارد مسیرهای React (`App.tsx`) با هدایت خودکار بر اساس سطح دسترسی و پنهان‌سازی هوشمند منوهای سایدبار و نوبار موبایل.
  - پیاده‌سازی ماتریس تعاملی مجوزها و قوانین مدیریت سلسله‌مراتبی (امکان تخصیص و ویرایش فقط برای سطوح پایین‌تر از خود).
  - به‌روزرسانی کاربر مدیر پیش‌فرض به نقش «مدیر عامل» و هماهنگی کامل فرانت‌اند، بک‌اند و پایگاه داده.
- **TASK-003: Hydra Agent Communication Protocol (ACP) Contracts (Active Milestone)**:
  - پیاده‌سازی و استقرار قراردادهای تایپ‌اسکریپتی ۵ و اسکیماهای Zod برای پروتکل ارتباطی ایجنت‌های هیدرا در `@workspace/api-zod` (`lib/api-zod/src/hydra-acp.contract.ts`).
  - تضمین عدم وجود کست‌های `any`، تفکیک نقش‌های ایجنتیک (President, Strategist, Architect, Auditor, Operator, System).
  - تثبیت قانون سقف ۲ راند مناظره سنا (`HYDRA_MAX_DEBATE_ROUNDS = 2`) و ساختار رسیدهای اجرایی قطعی (`HydraExecutionReceipt`).
  - Evidence: اجرای ۱۳ آزمون واحد با Vitest با نتیجه **۱۳ از ۱۳ پاس (۱۰۰٪)** در ۱۹ میلی‌ثانیه، بیلد موفقیت‌آمیز Vite فرانت‌اند با کد 0، و ثبت مستندات رسمی تحویل در `HANDOVER.md`.
- **Phase A1 Operational Foundation Completion & Official Freeze (Approved & Frozen)**:
  - حل و اعتبارسنجی ۳ تصمیم باز (D1 تنظیمات پایه، D2 تغییر رمز عبور توسط خود کاربر، D3 ممیزی و Audit Enabler).
  - پیاده‌سازی و سخت‌سازی امنیتی روت `POST /api/auth/change-password` همراه با رد رمزهای تکراری، ابطال توکن‌های فعال، اعتبارسنجی فارسی، لاگ ممیزی و دیالوگ اختصاصی در `profile.tsx`.
  - اعتبارسنجی و پیوند داینامیک پیشوندهای کدگذاری محصول (`productCodePrefix`)، مشتری (`customerCodePrefix`) و سفارش (`orderCodePrefix`) از جدول `settingsTable` در تراکنش‌های دیتابیس.
  - به‌روزرسانی سند معیار پذیرش `docs/01_PRD/A1-Acceptance-Criteria.md` به وضعیت تایید و فریز کامل (۱۰۰٪ پاس).
  - Evidence: آزمون‌های تایپ‌چک سراسری با کد 0 و بدون خطا، ۱۱ تست احراز هویت پاس‌شده در `auth.test.ts`، ۵ تست تنظیمات پاس‌شده در `settings.test.ts`، ۳ تست ممیزی پاس‌شده در `audit.test.ts`، بیلد کامل فرانت‌اند در ۱۳.۸ ثانیه.
  - وضعیت خروج: گیت A1 با موفقیت عبور کرد و فریز شد؛ فاز بعدی A2 (Sales & Field Core) آماده استارت است.
- **Wave 1 (`Phase A2.5`) & Wave 2 (`Phase A3`) Backend + OpenAPI + Verification (Completed):**
  - پذیرش [`ADR-012`](docs/ADR/ADR-012.md) و اجرای کامل ارتقاهای پخش مویرگی در دیتابیس (`products`, `customers`, `users`, `orders`, `collectionsTable`, `deliveriesTable`)، قراردادهای `openapi.yaml` و بازتولید کلاینت با `orval` v5.
  - پیاده‌سازی روت‌ها و سرویس‌های `collections.ts` (نقد/کارت/چک صیادی + همگام‌سازی دفتر کل `syncCustomerBalance`)، `deliveries.ts` (حواله ناوگان + لیست بارگیری کارتن/عدد + مرجوعی جزئی اتمیک)، `commissions.ts` (پورسانت پلکانی روی وصولی تسویه‌شده)، `alerts.ts` (۴ هشدار زنده)، و سخت‌سازی کامل `orders.ts` (تخفیف، اشانتیون، بازگشت موجودی، چک برگشتی، تطبیق مشتری ویزیت)، `visits.ts` (ایزولاسیون ویرایش/خواندن و تراکنش واحد) و `customers.ts` (RBAC تغییر اعتبار و فیلتر منطقه).
  - Evidence: `pnpm run typecheck` با کد ۰، `pnpm run test:libs` (۳۵ تست در ۴ فایل)، `artifacts/api-server` (۱۸۰ تست در ۲۶ فایل با `--fileParallelism=false` روی Kiri)، و `artifacts/nadraan` (۳۵ تست در ۱۱ فایل) — مجموعاً **۲۵۰ تست سبز در ۴۱ فایل مونو‌ریپو**.
