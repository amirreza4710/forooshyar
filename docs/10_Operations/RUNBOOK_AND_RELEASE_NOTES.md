# Runbook & Release Notes — Forooshyar Plus (فروشیار پلاس)
**نسخه:** Phase A5 Stabilization + Phase DP Pilot Ready  
**تاریخ انتشار:** ۲۰۲۶-۱۲-۰۴  

---

## ۱. یادداشت انتشار (Release Notes)

### قابلیت‌های کلیدی آماده پایلوت:
1. **هسته عملیات فروش و توزیع مویرگی (Sales & Field Core):**
   - ثبت ویزیت میدانی با مختصات GPS، چک‌این/چک‌اوت و اتصال دوطرفه به سفارش (`VIS-F01..F03`).
   - ثبت سفارش با کنترل خودکار سقف اعتبار مشتری (`SELECT ... FOR UPDATE`) و کسر اتمیک موجودی (`ORD-F01..F03`).
   - تسویه ناوگان و مرجوعی جزئی (`PARTIAL_RETURN`) با محاسبه قیمت واحد مؤثر و بازگشت موجودی (`deliveries.ts`).
2. **همگام‌سازی آفلاین دسته‌ای (`POST /api/sync/batch`):**
   - پشتیبانی کامل از ثبت آفلاین در موبایل، Idempotency اتمیک و ثبت لاگ ممیزی تراکنشی (`audit_logs`).
3. **سخت‌سازی دسترسی‌ها و اتوماسیون (`M1 RBAC & AUT-F01..F03`):**
   - یکپارچه‌سازی سلسله‌مراتب نقش‌ها (`ROLE_ALIASES`, `ROLE_LEVELS`) در بک‌اند و فرانت‌اند (`permissions.ts`).
   - سرویس اتوماسیون (`services/automation.ts`, `routes/automation.ts`) برای خلاصه روزانه، هشدار عدم فعالیت ویزیتور و یادآور وصولی‌ها.
4. **گزارش صبحگاهی زنده (`GET /api/dashboard/morning-briefing`):**
   - تجمیع موازی وصولی‌های سررسیدشده، پیشرفت خطی تارگت‌ها (`targetsPacing`) و انطباق ویزیت‌های امروز (`visitCompliance`) به همراه ویجت `MorningBriefing.tsx` در داشبورد.

---

## ۲. راهنمای عملیاتی (Operational Runbook)

### پیش‌نیازهای اجرا:
- Node.js 22 LTS + `pnpm` (استفاده از `npm`/`yarn` ممنوع)
- کانتینر PostgreSQL (`forooshyar-pg` در Kiri روی پورت `5432`)
- فایل `.env` در ریشه مخزن با `DATABASE_URL` معتبر

### دستورات روزمره عملیات:
1. **راه‌اندازی سرور یکپارچه پیش‌نمایش (پورت ۳۳۰۰):**
   ```powershell
   pnpm run preview:fullstack
   ```
2. **بررسی سلامت سرور محلی و تانل عمومی Kiri Cloud:**
   ```powershell
   node scripts/tunnel-watchdog.mjs
   ```
3. **پشتیبان‌گیری اتمیک ۱۵ جدول دیتابیس (نگه‌داشت ۵ نسخه آخر در `backups/`):**
   فقط پس از احراز هویت مقصد و مجوز پشتیبان‌گیری:
   ```powershell
   pnpm run db:backup
   ```
4. **بازیابی و Seed:** تمرین مجزای مصنوعی روی مقصد تازه و دورریختنی، با مجوز مستقل؛
   Restore فعلی `--seed` و مقصد غیر-loopback/مبهم/تولیدی را رد می‌کند.
   بازیابی تولید و بازگشت به `v0.1.0` صرفاً برنامه‌ریزی تا تأیید مستقل سازگاری نسخه است.
   گیت و محدودیت‌ها در [Runbook](../09_Development/Runbook.md) بخش ۳ ثبت شده‌اند.
5. **چک‌لیست تست دود (Smoke Test) پیش از تحویل:**
   - `pnpm run typecheck` (خروجی `0`)
   - `pnpm run test:libs` (پاس شدن تمام تست‌های قرارداد)
   - `pnpm --filter @workspace/api-server test` (با کانتینر روشن `forooshyar-pg`)
   - `pnpm --filter @workspace/nadraan test --reporter=dot`
   - `pnpm run build`
