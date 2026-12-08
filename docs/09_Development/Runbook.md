# راهنمای عملیاتی (Runbook) — فروشیار پلاس (Forooshyar Plus)

> این سند نسخه یکپارچه و قابل‌اجرا از `docs/10_Operations/RUNBOOK_AND_RELEASE_NOTES.md`
> است؛ محتوای آن از همان سند و از اسکریپت‌های واقعی مخزن استخراج شده است.

## ۱. پیش‌نیازهای اجرا

- Node.js 22 LTS (در محیط فعلی Node 24) + `pnpm` نسخه ۱۰ — استفاده از `npm`/`yarn`
  برای مدیریت بسته‌ها ممنوع است.
- PostgreSQL 16: یا کانتینر `forooshyar-pg` در Kiri روی پورت `5432` یا PostgreSQL
  میزبان روی همان پورت (دیتابیس `farakhorasan_db`).
- فایل `.env` در ریشه مخزن با `DATABASE_URL` معتبر؛ برای پیش‌نمایش `SESSION_SECRET`
  حداقل ۱۶ کاراکتر لازم است.

## ۲. دستورات روزمره عملیات

```bash
# راه‌اندازی سرور یکپارچه پیش‌نمایش (پورت ۳۳۰۰)
pnpm run preview:fullstack

# بررسی سلامت سرور محلی و تانل عمومی
node scripts/tunnel-watchdog.mjs

# پشتیبان‌گیری خودکار ۱۱ جدول دیتابیس (نگه‌داشت ۵ نسخه آخر در backups/)
node scripts/backup-db.mjs

# بازیابی تراکنشی از اسنپ‌شات (شمارش ردیف‌ها با اسنپ‌شات مطابقت داده می‌شود)
node scripts/restore-db.mjs backups/backup-<timestamp>.json

# بازگشت به وضعیت تازه سیدشده (حذف همه داده و سید دوباره)
node scripts/restore-db.mjs --seed

# بررسی یکپارچگی زنده دیتابیس (فقط خواندنی؛ خروج ۰ یعنی سالم)
node scripts/verify-integrity.mjs

# گزارش KPI زنده پایلوت (پیش‌فرض متنی، یا --format json)
node scripts/pilot-kpi-report.mjs --format json

# ایمپورت داده پایلوت از CSV (کالا / مشتری / کاربر)
node scripts/import-pilot-csv.mjs --type products --file data/products.csv

# بذرپاشی داده‌های پایلوت (۶ ویزیتور، ۸ مشتری GPSدار، ۲۰۰ کالای FMCG)
pnpm --filter @workspace/scripts exec tsx src/seed.ts

# تست‌ها
pnpm run typecheck
pnpm run test:libs
pnpm --filter @workspace/api-server test
node scripts/e2e/run-e2e.mjs --all --format dot
```

## ۳. بازیابی از پشتیبان و بازگشت (Backup Recovery & Rollback)

1. آخرین اسنپ‌شات معتبر را پیدا کنید: `ls -t backups/backup-*.json | head -1`.
2. سلامت فایل را بررسی کنید: فایل باید `meta` و `data` با هر ۱۱ جدول داشته باشد؛
   `scripts/restore-db.mjs` قبل از هر تغییری ساختار را اعتبارسنجی می‌کند و فایل
   خراب یا ناقص را با خروج غیرصفر رد می‌کند، بدون اینکه دیتابیس تغییر کند.
3. بازیابی: `node scripts/restore-db.mjs <فایل>` — بازیابی در یک تراکنش واحد انجام
   می‌شود؛ اگر درج هر ردیف خطا بدهد، کل تراکنش Rollback می‌شود و دیتابیس دست‌نخورده
   می‌ماند. پس از بازیابی، شمارش ردیف‌ها با `meta.tables` اسنپ‌شات مقایسه می‌شود.
4. بازگشت نسخه (Rollback): نسخه قبلی کد را از روی تگ گیت مستقر کنید و سپس
   اسنپ‌شات سازگار با همان نسخه را بازیابی کنید.
5. اگر اسنپ‌شاتی ندارید: `node scripts/restore-db.mjs --seed` دیتابیس را به وضعیت
   تازه سیدشده برمی‌گرداند (داده‌های عملیاتی از دست می‌روند — فقط در محیط پایلوت
   و با تایید مدیر انجام شود).

## ۴. عیب‌یابی PostgreSQL و Kiri

- **پورت ۵۴۳۲ پاسخ نمی‌دهد:** وضعیت کلاستر را ببینید (`pg_lsclusters`) و
  `pg_isready -h 127.0.0.1 -p 5432` را اجرا کنید؛ کلاستر میزبان با
  `pg_ctlcluster 16 main start` بالا می‌آید.
- **Kiri نمی‌تواند کانتینر اجرا کند (`mount sys: Operation not permitted`):**
  محدودیت ساختاری سلول فعلی است (بدون `CAP_SYS_ADMIN`)؛ Kiri 0.3.2 راه جایگزین
  ندارد — از PostgreSQL میزبان استفاده کنید، نه از کانتینر Kiri.
- **Kiri نمی‌تواند ایمیج پول کند (خطای DNS):** سرویس Kiri پروکسی HTTP میزبان را
  به ارث نمی‌برد؛ drop-in پروکسی در `/etc/systemd/system/kiri.service.d/` لازم
  است (در صورت تعویض ماشین مجازی از بین می‌رود — اسکریپت بازیابی:
  `workspace/tools/kiri/recover-after-reboot.sh`).
- **تانل عمومی ۴۰۴ می‌دهد (`No tunnel here`):** یعنی `kiri share` لاگین نکرده یا
  تانل بالا نیست؛ `pnpm run kiri:share` را اجرا کنید و خروجی
  `node scripts/tunnel-watchdog.mjs` را ببینید (وضعیت DEGRADED یعنی سرور محلی
  سالم است ولی تانل در دسترس نیست).

## ۵. عیب‌یابی یکپارچگی داده

- `node scripts/verify-integrity.mjs` پنج دسته را بررسی می‌کند: موجودی منفی،
  تطابق مالی سفارش (`total = subtotal - discount - returnedAmount`)، مانده دفتر
  مشتری، تطابق مرجوعی حواله و کلیدهای خارجی یتیم. هر خطا با جزئیات چاپ و خروج
  غیرصفر برمی‌گردد.
- توجه: مشتری‌های سیدشده مانده اولیه (Opening Balance) دارند که پشتوانه سفارشی
  ندارد؛ این مانده‌ها عمداً در چک دفتر نادیده گرفته می‌شوند و فقط مشتری‌های
  دارای سابقه سفارش با فرمول دفتر (`Σسفارش‌ها − Σوصولی‌های تسویه‌شده`) سنجیده می‌شوند.

## ۶. چک‌لیست تست دود (Smoke Test) پیش از تحویل

- `pnpm run typecheck` (خروجی `0`)
- `pnpm run test:libs` (تمام تست‌های قرارداد سبز)
- `pnpm --filter @workspace/api-server test` (با دیتابیس روشن)
- `node scripts/e2e/run-e2e.mjs --all --format dot`
- `pnpm run build`
