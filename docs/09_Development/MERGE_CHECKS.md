# چک‌های الزامی مرج (Merge Checks) — فروشیار پلاس

> مرجع حقیقت مرج = **CI سبز گیت‌هاب** (ورک‌فلو `.github/workflows/ai-pr-check.yml`).
> سبز بودن تست‌ها روی VM یا لپ‌تاپ، جای CI را نمی‌گیرد؛ CI روی `postgres:15-alpine`
> و با `DATABASE_URL` موقت خودش اجرا می‌شود.

## ۱. جاب‌های الزامی — همه باید سبز باشند

| جاب CI | چه می‌کند | معادل محلی |
|---|---|---|
| Typecheck | `pnpm run typecheck` روی کل مونو‌ریپو | `pnpm run typecheck` |
| Library Tests (no database) | `pnpm run test:libs` — بدون دیتابیس، بدون `DATABASE_URL` | `env -u DATABASE_URL pnpm run test:libs` |
| API Server Tests | `drizzle-kit push` روی دیتابیس موقت CI + `pnpm --filter @workspace/api-server run test` | نیازمند `DATABASE_URL` (میزبان یا CI) |
| Frontend Tests & Build | `pnpm --filter @workspace/nadraan run test` + `pnpm run build` | `pnpm --filter @workspace/nadraan run test` |
| Mandatory Docs Check | وجود `PROJECT_STATE.md` ،`ARCHITECTURE_GRAPH.md` ،`docs/README.md` ،`AGENTS.md` | `test -f` روی همان چهار فایل |

- هیچ‌کدام از جاب‌ها به Kiri وابسته نیست؛ دیتابیس CI از سرویس‌کانتینر
  `postgres:15-alpine` می‌آید و پس از ران پاک می‌شود.
- `postgres:15-alpine` عمداً نگه داشته شده (نسخه‌ای که سوئیت در CI با آن
  وریفای شده)؛ مهاجرت به `:16` جداگانه و با اثبات سبز شدن CI انجام می‌شود.

## ۲. تنظیمات پیشنهادی Branch Protection روی `main`

این تنظیمات از کد قابل اعمال نیست؛ در GitHub → Settings → Branches → `main`
اعمال می‌شود:

1. **Require a pull request before merging** — مرج مستقیم به `main` ممنوع.
2. **Require status checks to pass before merging** — پنج جاب جدول بالا
   (نام دقیق جاب‌ها در ستون اول) + جاب `Audit Agent Changes` از ورک‌فلو
   `agent-microtask-gate.yml` را به‌عنوان Required انتخاب کن.
3. **Require branches to be up to date before merging** — PR باید با `main`
   به‌روز باشد (تست روی کد نهایی، نه کد قدیمی).
4. **Do not allow bypassing the above settings** — حتی برای مالک مخزن.
5. حذف شاخه پس از مرج (Delete head branches) روشن باشد تا شاخه‌های انباشته
   مثل زنجیره PR-96 تا PR-98 تکرار نشوند.

## ۳. وقتی CI قرمز است

- اول لاگ همان جاب را بخوان؛ تجربه اخیر: جا افتادن موک جدول جدید (مثل
  `invoiceSequencesTable`) یا میگریشن، همان تست‌های ساخت سفارش را قرمز می‌کند.
- شکست `Library Tests` یعنی یک تست خالص کتابخانه‌ای شکسته و هیچ ربطی به
  دیتابیس ندارد؛ همان دستور محلی بالا آن را بازتولید می‌کند.
- هرگز برای سبز کردن CI، تست را حذف یا `skip` نکن؛ علت را رفع کن یا در
  توضیح PR بنویس چرا قرمز است و چه تصمیمی لازم دارد.
