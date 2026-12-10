# چک‌های الزامی مرج (Merge Checks) — فروشیار پلاس

> مرجع حقیقت مرج = **CI سبز گیت‌هاب** (ورک‌فلوهای `.github/workflows/ai-pr-check.yml`
> و `.github/workflows/agent-microtask-gate.yml`).
> سبز بودن تست‌ها روی VM یا لپ‌تاپ، جای CI را نمی‌گیرد؛ CI روی `postgres:15-alpine`
> و با `DATABASE_URL` موقت خودش اجرا می‌شود.

## ۱. جاب‌های الزامی — همه باید سبز باشند

| جاب CI | چه می‌کند | معادل محلی |
|---|---|---|
| Typecheck | `pnpm run typecheck` روی کل مونو‌ریپو + Secret Scan با gitleaks (اسکن بازه کامیت‌های PR؛ سکرت تازه‌معرفی‌شده بلوکه می‌کند) | `pnpm run typecheck` |
| Library Tests (no database) | `pnpm run test:libs` — بدون دیتابیس، بدون `DATABASE_URL` | `env -u DATABASE_URL pnpm run test:libs` |
| API Server Tests | `drizzle-kit push` روی دیتابیس موقت CI + `pnpm --filter @workspace/api-server run test` + `pnpm --filter @workspace/api-server run build` | نیازمند `DATABASE_URL` (میزبان یا CI) |
| Frontend Tests & Build | `pnpm --filter @workspace/nadraan run test` + `pnpm run build` | `pnpm --filter @workspace/nadraan run test` |
| Mandatory Docs Check | اسکریپت `.github/scripts/ci-docs-drift.sh`: ‏(a)‏ تغییر کد محصول (`artifacts/`، `lib/`، `scripts/`، `package.json`، `pnpm-workspace.yaml`) بدون `PROJECT_STATUS.md`/`CHANGELOG.md`؛ ‏(b)‏ نشانگرهای بنر + آدرس دموی زنده در `README.md`؛ ‏(c)‏ نبود Antigravity/Kiri به‌عنوان ابزار جاری در `AGENTS.md` (به‌جز بخش «تاریخچه»)؛ ‏(d)‏ وجود `PROJECT_STATE.md` ،`ARCHITECTURE_GRAPH.md` ،`docs/README.md` ،`AGENTS.md` | `bash .github/scripts/ci-docs-drift.sh` |
| Audit Agent Changes | فقط گاردریل scope و سیاست‌ها (فایل‌های سکرت، lockfile ممنوع، symlink، `.gitignore`، اعتبارسنجی `pnpm-workspace.yaml`، قانون ترکیب تغییر `.github/`) + کامنت بازخورد؛ تست/بیلد در این جاب تکرار نمی‌شود — در `ai-pr-check.yml` اجرا می‌شود | — (گاردریل scope فقط در CI) |

جاب **Dependency Audit** (`pnpm audit --prod --audit-level=high`) روی high/critical قرمز
می‌شود (moderate/low فقط در لاگ گزارش می‌شوند) ولی **هنوز جزو چک‌های الزامی نیست** —
افزودن آن به Branch Protection قدم جداست و پس از مرج این تغییر انجام می‌شود.

- هیچ‌کدام از جاب‌ها به Kiri وابسته نیست؛ دیتابیس CI از سرویس‌کانتینر
  `postgres:15-alpine` می‌آید و پس از ران پاک می‌شود.
- `postgres:15-alpine` عمداً نگه داشته شده (نسخه‌ای که سوئیت در CI با آن
  وریفای شده)؛ مهاجرت به `:16` جداگانه و با اثبات سبز شدن CI انجام می‌شود.
- اکشن‌های همه ورک‌فلوها به SHA کامیت پین شده‌اند (نه تگ متحرک).

## ۲. وضعیت Branch Protection روی `main` (اعمال‌شده با API گیت‌هاب)

- **Require a pull request before merging** — مرج مستقیم به `main` ممنوع (اعمال‌شده).
- **Require status checks to pass before merging** — شش جاب جدول بالا (نام دقیق
  جاب‌ها در ستون اول) + جاب `Audit Agent Changes`؛ **strict** (شاخه باید با `main`
  به‌روز باشد — تست روی کد نهایی، نه کد قدیمی).
- **Do not allow bypassing the above settings (`enforce_admins: true`)** — حتی
  مالک مخزن هم نمی‌تواند با چک قرمز مرج کند.
- **Required approvals: 0** — مکانیزم PR اجباری است، ولی تاییدیه لازم نیست (توسعه تک‌نفره).
- محدودیت پوش‌گذار (restrictions) گذاشته نشده؛ فورس‌پوش و حذف شاخه ممنوع است.
- پیشنهاد (تنظیم ریپو، نه Branch Protection): حذف شاخه پس از مرج (Delete head
  branches) را روشن کن تا شاخه‌های انباشته مثل زنجیره PR-96 تا PR-98 تکرار نشوند.

## ۳. وقتی CI قرمز است — قانون ایستاده: هرگز دور نزن

- **چک قرمز یعنی علت را رفع کن، نه دروازه را.** مرج با چک قرمز ممنوع است — حتی
  با مستندسازی در توضیح PR. اگر گیر کردی، اسکلیت کن؛ هرگز چک را دور نزن،
  `skip` نکن و override نزن.
- اول لاگ همان جاب را بخوان؛ تجربه اخیر: جا افتادن موک جدول جدید (مثل
  `invoiceSequencesTable`) یا میگریشن، همان تست‌های ساخت سفارش را قرمز می‌کند.
- شکست `Library Tests` یعنی یک تست خالص کتابخانه‌ای شکسته و هیچ ربطی به
  دیتابیس ندارد؛ همان دستور محلی بالا آن را بازتولید می‌کند.
- هرگز برای سبز کردن CI، تست را حذف یا `skip` نکن.
- کامنت بازخورد Audit روی همان PR به‌روز می‌شود (یک کامنت واحد با مارکر
  `agent-microtask-gate-feedback`)؛ قدم‌های failed/skipped/passed در آن جدا
  گزارش می‌شوند.
