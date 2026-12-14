# اسکیل Agent فروشیار پلاس

## هدف

اسکیل `forooshyar-plus` راهنمای داخلی ایجنت‌های هوش مصنوعی است که روی پروژهٔ فروشیار پلاس کار می‌کنند. هدف آن کاهش خطای Agent در فهم دامنهٔ فروش و توزیع، قرارداد API، نقش‌ها، چندمستأجری، موجودی، اعتبار مشتری، وصولی، تحویل، گزارش‌ها و قوانین امنیتی است.

این اسکیل دستیار مشتری نهایی نیست و به‌تنهایی مجوز ثبت سفارش، تأیید اعتبار، تغییر قیمت، تغییر نقش یا حذف داده ایجاد نمی‌کند. مجوز واقعی همیشه از احراز هویت، RBAC سمت سرور، قرارداد API و اعتبارسنجی‌های تراکنشی می‌آید.

## محل نگهداری

نسخهٔ پروژه‌ای اسکیل در این مسیر است:

```text
.agents/skills/forooshyar-plus/
├── SKILL.md
└── references/
    ├── agent-guide.md
    ├── domain-reference.md
    └── api-reference.md
```

`SKILL.md` راهنمای اصلی است. `agent-guide.md` workflow کامل Agent را توضیح می‌دهد. `domain-reference.md` خلاصهٔ نقش‌ها، مسیرها و قواعد دامنه است. `api-reference.md` از `lib/api-spec/openapi.yaml` تولید شده و مرجع endpointها و schemaهای API است.

## نسخه و سازگاری

- نسخهٔ فعلی محصول: `0.1.0`
- نسخهٔ فعلی Skill: `forooshyar-plus-skill 0.1.0`
- خط سازگار محصول: `0.1.x`
- سیاست رسمی Semantic Versioning و فرآیند Release: `docs/00_Project/VERSIONING.md`

تغییرات سازگار در workflow یا مرجع Skill می‌توانند نسخهٔ Skill را در سطح `MINOR` یا `PATCH` افزایش دهند. تغییر ناسازگار در قرارداد API یا دستورهای عملیاتی Skill نیازمند افزایش `MAJOR` است. تغییر typo یا مستندات داخلی، بدون اثر قراردادی، به‌تنهایی Release جدید محصول ایجاد نمی‌کند.

## زمان استفاده

Agent باید پیش از این کارها Skill را بخواند:

- تغییر یا تحلیل منطق مشتری، محصول، ویزیت، سفارش، موجودی، وصولی، تحویل، هدف یا پورسانت؛
- تغییر endpoint، schema یا hookهای API؛
- بررسی دسترسی نقش‌ها، tenant isolation، audit یا هشدارهای عملیاتی؛
- تحلیل رفتار داشبورد، گزارش‌ها، automation یا Hydra؛
- عیب‌یابی خطاهایی که ممکن است از اعتبار، موجودی، مجوز، سازمان یا تراکنش ناشی شوند.

## منابع مرجع

Skill جایگزین اسناد canonical پروژه نیست. Agent باید برای تغییرات واقعی، منابع زیر را نیز طبق ترتیب `AGENTS.md` بخواند:

1. `PROJECT_STATE.md`
2. `AGENTS.md`
3. `README.md`
4. `docs/00_Project/Roadmap.md`
5. سند canonical مربوط به همان حوزه
6. `lib/api-spec/openapi.yaml` و schema/route واقعی

در اختلاف بین راهنمای Skill و کد یا قرارداد فعلی، کد سرور و قرارداد API برای رفتار اجرایی و اسناد حاکمیتی برای تصمیم محصول مرجع هستند. اختلاف را گزارش کنید و آن را بی‌صدا حل نکنید.

## نگهداری و به‌روزرسانی

مالک مسیرهای پروژه طبق `AGENTS.md` مسئول بررسی تغییرات Skill است. هر زمان نقش‌ها، routeها، schemaها، قوانین اعتبار/موجودی یا workflowهای اصلی تغییر کرد، این موارد را بررسی کنید:

- `SKILL.md` برای قواعد و workflow اصلی؛
- `references/domain-reference.md` برای نقش‌ها و مدل دامنه؛
- `references/api-reference.md` پس از تغییر OpenAPI؛
- این سند برای هدف، محل نگهداری و منابع مرجع.

پس از تغییر Skill، آن را با دستور زیر اعتبارسنجی کنید:

```bash
python3 /home/ubuntu/skills/skill-creator/scripts/quick_validate.py \
  --path .agents/skills/forooshyar-plus
```

برای ساخت بستهٔ قابل نصب، از packager رسمی Skill Creator استفاده کنید. خروجی بسته را داخل Skill یا مسیرهای runtime برنامه قرار ندهید:

```bash
python3 /home/ubuntu/skills/skill-creator/scripts/package_skill.py \
  .agents/skills/forooshyar-plus \
  ./forooshyar-plus.skill
```

## مرزهای ایمنی

Agent می‌تواند تحلیل، خلاصه‌سازی، پیشنهاد، پیش‌نویس و بررسی سازگاری انجام دهد. Agent نباید بدون تأیید انسانی و کنترل سرور، تصمیم اعتباری، تغییر قیمت یا پورسانت، تخصیص نقش، حذف داده، تسویه مالی یا تغییر policy را تأیید یا اجرا کند.

هر تغییر code یا API باید از مسیرهای مالکیت، تست، typecheck، codegen و مستندسازی پروژه عبور کند. Skill فقط راهنمای Agent است و جایگزین validation سمت سرور، audit یا review انسانی نیست.
