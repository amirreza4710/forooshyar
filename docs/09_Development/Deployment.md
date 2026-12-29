# راهنمای استقرار (Deployment) — فروشیار پلاس (Forooshyar Plus)

> این سند از `docs/10_Operations/RUNBOOK_AND_RELEASE_NOTES.md` و اسکریپت‌های واقعی
> مخزن (`package.json`، `scripts/start-preview.mjs`، `artifacts/nadraan/vite.config.ts`)
> استخراج شده است.

## ۱. نمای کلی استقرار

- **فرانت‌اند:** React 19 + Vite + Tailwind (`artifacts/nadraan/`) — خروجی بیلد در
  `artifacts/nadraan/dist/public` و توسط همان سرور Express روی پورت ۳۳۰۰ سرو می‌شود.
- **بک‌اند:** Express 5 + PostgreSQL + Drizzle ORM (`artifacts/api-server/`).
- **دیتابیس:** PostgreSQL 16 روی میزبان (و تصویر `postgres:15-alpine` در `docker-compose.yml` و CI)، دیتابیس `farakhorasan_db`، پورت `5432`.
- **مدیر بسته:** فقط `pnpm` (نسخه ۱۰). استفاده از `npm`/`yarn` و lockfileهای آن‌ها ممنوع است.

## ۲. متغیرهای محیطی (Environment Variables)

| متغیر | الزامی | توضیح |
|---|---|---|
| `DATABASE_URL` | بله | رشته اتصال PostgreSQL، مثلاً `postgresql://farakhorasan@127.0.0.1:5432/farakhorasan_db` (رمز عبور را فقط از Secret Manager یا متغیر محیطی تزریق کنید؛ هرگز رمز را در مستندات یا گیت commit نکنید). |
| `SESSION_SECRET` | بله | کلید امضای JWT و نشست؛ **حداقل ۱۶ کاراکتر** و متفاوت در هر محیط. مقدار کوتاه‌تر باعث خطای احراز هویت و شکست تست‌های E2E می‌شود. |
| `NODE_ENV` | خیر (پیش‌فرض `production`) | حالت اجرای سرور؛ در `docker-compose.yml` و `artifacts/api-server/Dockerfile` به‌صورت پیش‌فرض `production` است. در این حالت روت `POST /api/dev/seed-admin` غیرفعال (۴۰۴) است و لاگر JSON ساخت‌یافته تولید می‌کند. |
| `CORS_ORIGIN` | خیر | فهرست مبدأهای مجاز CORS با جداکنندهٔ ویرگول (`,`)؛ در `docker-compose.yml` از `.env` یا shell به کانتینر `api` فوروارد می‌شود و در حالت خالی در `production` دسترسی cross-origin بسته می‌ماند. |
| `LOG_LEVEL` | خیر (پیش‌فرض `info`) | سطح لاگ pino (مانند `info`، `warn`، `debug`)؛ در `docker-compose.yml` با پیش‌فرض `info` به کانتینر `api` پاس داده می‌شود. |
| `SEED_TOKEN` | اختیاری (opt-in برای سید ادمین) | توکن هدر `x-seed-token` برای `POST /api/dev/seed-admin`؛ هیچ مقدار پیش‌فرضی در `docker-compose.yml` ندارد و فقط با تنظیم صریح `SEED_TOKEN` در کنار `NODE_ENV=development` فعال می‌شود (در `production` یا در نبود توکن همیشه ۴۰۴ می‌دهد). |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` | همراه SEED_TOKEN | نام کاربری و رمز ادمین سیدشده توسط روت dev-seed. |
| `PORT` | خیر (پیش‌فرض ۳۳۰۰) | پورت سرور یکپارچه پیش‌نمایش (در `docker-compose.yml` درون کانتینر `api` روی `3000` ثابت است). |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | در Docker/Kiri | پیش‌فرض‌ها در `docker-compose.yml` (تصویر `postgres:15-alpine`): کاربر `farakhorasan`، دیتابیس `farakhorasan_db`. |
| `VITE_DEMO_MODE` | در بیلد | **هشدار: برای بیلد زنده حتماً `VITE_DEMO_MODE=false` تنظیم کنید.** پیش‌فرض `vite.config.ts` مقدار `"true"` است و بیلد با آن توکن دمو (`forooshyar_demo_token`) را در باندل نگه می‌دارد؛ تست دود T4-P3 چنین باندلی را رد می‌کند. |

## ۳. مراحل بیلد و استقرار

```bash
# ۱. نصب وابستگی‌ها
pnpm install

# ۲. تایپ‌چک و تست
pnpm run typecheck
pnpm run test:libs
pnpm --filter @workspace/api-server test

# ۳. بیلد فرانت‌اند برای محیط زنده (توجه به VITE_DEMO_MODE=false)
VITE_DEMO_MODE=false pnpm --filter @workspace/nadraan build

# ۴. بیلد سرور
pnpm --filter @workspace/api-server build

# ۵. اعمال اسکیما و Seed در این راهنما فقط برنامه‌ریزی است.
# تمرین جداگانه پس از مجوز مستقل، صرفاً روی دیتابیس مصنوعی تازه، مستقل،
# دورریختنی و با هویت مقصد تأییدشده؛ نه روی دیتابیس موجود، پایلوت یا تولید.
# هیچ فرمان تغییر اسکیما یا Seed در این مسیر اجرایی ارائه نمی‌شود.

# ۶. راه‌اندازی سرور یکپارچه
pnpm run preview:fullstack
```

## ۴. استقرار با Kiri / Docker

- **Kiri:** `kiri share 3300 --name forooshyar` تانل عمومی
  `https://forooshyar.runkiri.cloud` را می‌سازد (نیازمند ورود به `kiri share`).
  کانتینر دیتابیس `forooshyar-pg` روی پورت `5432` تعریف شده است؛ توجه کنید که
  اجرای کانتینر در سلول فعلی به‌علت نبود `CAP_SYS_ADMIN` مسدود است — در آن
  صورت از PostgreSQL میزبان استفاده کنید (راهنما در `Runbook.md` بخش ۴).
- **Docker (جایگزین):** `docker-compose.yml` سرویس‌های `db` (تصویر `postgres:15-alpine`)، `db-migrate`، `api`
  و `web` را تعریف می‌کند؛ `db-migrate` اسکیما را با `drizzle-kit push` اعمال می‌کند.
  سرویس `api` به‌صورت پیش‌فرض با `NODE_ENV=production` و `LOG_LEVEL=info` بالا می‌آید،
  Docker Compose مقادیر صریح متغیرهای پیکربندی را از `.env` پروژه یا shell می‌گیرد.
  کل فایل `.env` وارد محیط کانتینر نمی‌شود؛ `CORS_ORIGIN` و `SEED_TOKEN`
  در صورت تنظیم‌نشدن خالی می‌مانند.
- **سلامت:** `GET /api/healthz` باید ۲۰۰ با `{"status":"ok"}` بدهد؛
  `node scripts/tunnel-watchdog.mjs` سلامت محلی و تانل را با هم گزارش می‌کند.

## ۵. نکات امنیتی استقرار

- `SESSION_SECRET` را هرگز در مخزن commit نکنید و در هر محیط مقدار یکتا و
  حداقل ۱۶ کاراکتری بگذارید.
- `SEED_TOKEN` کاملاً opt-in است و مقدار پیش‌فرضی در `docker-compose.yml` ندارد؛
  تنها در صورت نیاز به تست محلی `POST /api/dev/seed-admin` (مانند `scripts/Verify-Sprint0.ps1`)
  مقدار آن را همراه با `NODE_ENV=development` در `.env` یا shell تنظیم کنید. در
  `NODE_ENV=production` روت dev-seed همیشه ۴۰۴ می‌دهد.
  اسکریپت بررسی Sprint 0 پیش از شروع عملیات، وجود `SEED_TOKEN` و
  `SEED_ADMIN_PASSWORD` را بررسی می‌کند.
- بیلد زنده را فقط با `VITE_DEMO_MODE=false` منتشر کنید تا حالت دمو و توکن نمایشی
  از باندل حذف شود.
- پشتیبان‌گیری پیش از استقرار فقط با مجوز و احراز هویت مقصد:
  `pnpm run db:backup` اسنپ‌شات اتمیک ۱۵ جدول را می‌سازد و پنج نسخهٔ اخیر را نگه می‌دارد.
  بازگشت عملیاتی به نسخهٔ پیشین، از جمله `v0.1.0`، فعلاً فقط برنامه‌ریزی است؛
  سازگاری نسخه/اسکیما/اسنپ‌شات باید در تمرین مصنوعی ایزوله و مجزا تأیید شود.
  Restore فعلی مقصد غیر-loopback، مبهم و تولیدی و حالت `--seed` را رد می‌کند.
  برای گیت کامل به [Runbook، بخش ۳](Runbook.md#۳-بازیابی-از-پشتیبان-و-بازگشت-backup-recovery--rollback)
  مراجعه کنید؛ هیچ اجرای Restore یا Seed روی دادهٔ عملیاتی مجاز نیست.
