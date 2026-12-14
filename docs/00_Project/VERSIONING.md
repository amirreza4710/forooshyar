# سیاست نسخه‌گذاری و انتشار فروشیار پلاس

## دامنه

این سند سیاست رسمی نسخه‌گذاری پروژهٔ فروشیار پلاس است. نسخهٔ محصول، نسخهٔ Skill پروژه‌ای و Tagهای Git باید از قواعد [Semantic Versioning 2.0.0](https://semver.org/) پیروی کنند.

نسخهٔ رسمی محصول در `package.json` ریشه نگهداری می‌شود. packageهای داخلی monorepo فعلاً منتشرشدنی نیستند و لازم نیست نسخهٔ مستقل داشته باشند؛ نسخهٔ آن‌ها می‌تواند `0.0.0` باقی بماند.

## قالب نسخه

نسخه‌ها با قالب زیر ثبت می‌شوند:

```text
MAJOR.MINOR.PATCH
```

Tag رسمی Git نیز با پیشوند `v` ساخته می‌شود:

```text
vMAJOR.MINOR.PATCH
```

نسخهٔ خط توسعهٔ فعلی، تا پیش از `1.0.0`، به‌صورت `0.x.y` است. این یعنی محصول هنوز می‌تواند قراردادهای مهم خود را پیش از نسخهٔ پایدار تغییر دهد، اما هر تغییر باید طبق جدول زیر طبقه‌بندی شود.

| نوع تغییر | افزایش نسخه | نمونه |
| --- | --- | --- |
| اصلاح سازگار با قبل، بدون تغییر قرارداد عمومی | `PATCH` | `0.1.1` |
| قابلیت جدید سازگار با قبل | `MINOR` | `0.2.0` |
| تغییر ناسازگار در API، schema، دیتابیس یا رفتار اصلی | `MAJOR` | `1.0.0` |
| مستندات، CI یا refactor داخلی بدون اثر عمومی | بدون Release | — |
| تغییر Skill فقط در متن یا typo | بدون افزایش محصول؛ در صورت انتشار مستقل، `PATCH` | — |
| قابلیت یا workflow تازه برای Skill | نسخهٔ Skill `MINOR` | — |
| تغییر ناسازگار در قرارداد Skill یا API مرجع آن | نسخهٔ Skill `MAJOR` | — |

اگر یک commit هم‌زمان چند نوع تغییر داشته باشد، بزرگ‌ترین سطح لازم اعمال می‌شود. هر `BREAKING CHANGE` باید صریحاً در Pull Request و changelog ثبت شود.

## نسخهٔ مبنا

نسخهٔ رسمی مبنای پروژه در این مرحله:

```text
Product: Forooshyar Plus 0.1.0
Skill:   forooshyar-plus-skill 0.1.0
Tag:     v0.1.0
```

نسخهٔ Skill در سند حاکمیتی آن (`docs/08_AI/FOROOSHYAR_PLUS_AGENT_SKILL.md`) ثبت می‌شود. Skill تا وقتی فقط از داخل همین repository مصرف می‌شود، Release مستقل لازم ندارد؛ Tag محصول نسخهٔ هماهنگ آن را نیز مشخص می‌کند.

## Pull Request و Commit

پیام commitها از الگوی Conventional Commits استفاده می‌کند:

```text
feat(orders): add deferred-payment validation
fix(collections): preserve balance after bounced cheque
docs(ai): document the project Skill
ci(ai): validate the Skill package
```

برای تغییر ناسازگار از `!` یا trailer استفاده شود:

```text
feat(api)!: replace order status contract
```

یا:

```text
BREAKING CHANGE: order status values have changed
```

هر PR باید در صورت ارتباط، نوع تغییر نسخه‌ای خود را مشخص کند: `none`, `patch`, `minor` یا `major`.

## Changelog

`CHANGELOG.md` محل ثبت تاریخچهٔ قابل‌خواندن نسخه‌هاست. تغییرات آماده‌نشده در بخش `Unreleased` ثبت می‌شوند. هنگام Release:

1. بخش مناسب `Unreleased` بررسی و به نسخهٔ جدید منتقل می‌شود.
2. شمارهٔ نسخه و تاریخ انتشار ثبت می‌شود.
3. نسخهٔ `package.json` با همان شماره هماهنگ می‌شود.
4. تست‌ها، typecheck، build و Checkهای اجباری CI باید سبز باشند.

برای تغییرات فقط مستنداتی یا CI که قرارداد عمومی محصول را تغییر نمی‌دهند، ثبت در `Unreleased` کافی است و Release جداگانه لازم نیست.

## فرآیند Release

Release فقط از commitی روی `main` ساخته می‌شود که:

- PR آن Merge شده باشد؛
- همهٔ Checkهای اجباری سبز باشند؛
- `package.json` و `CHANGELOG.md` شمارهٔ یکسان داشته باشند؛
- تغییر ناسازگار بدون اعلام قبلی وارد نشده باشد.

Tag و GitHub Release به‌صورت دستی و با تأیید مالک پروژه ساخته می‌شوند؛ انتشار خودکار پس از هر Merge فعال نیست. دستور نمونه:

```bash
git switch main
git pull --ff-only origin main
git tag -a v0.1.0 -m "Release v0.1.0"
git push origin v0.1.0
```

پس از Push موفق Tag، یک GitHub Release با همان Tag و متن بخش متناظر `CHANGELOG.md` ساخته می‌شود. Tag را جابه‌جا یا بازنویسی نکنید؛ برای اصلاح Release، نسخهٔ Patch جدید بسازید.

## اعتبارسنجی CI

CI در Pull Request باید دست‌کم این موارد را کنترل کند:

- معتبر بودن نسخهٔ JSON ریشه؛
- هماهنگی نسخهٔ Tag با `package.json` هنگام انتشار؛
- وجود بخش متناظر نسخه در `CHANGELOG.md`؛
- سبز بودن تست‌ها، typecheck، build و validator مربوط به Skill.

هر تغییری در این سیاست، خودش یک تغییر مستنداتی است و باید در `CHANGELOG.md` یا بخش `Unreleased` توضیح داده شود.
