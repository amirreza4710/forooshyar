# Drizzle execute vs select

- `db.execute(...)` یک آبجکت `{ rows: [] }` برمی‌گرداند، نه آرایهٔ قابل spread؛ برای دسترسی به ردیف‌ها از `.rows` استفاده کن.
- `db.select(...)` آرایهٔ ردیف‌ها را مستقیم برمی‌گرداند.
- اشتباه رایج: spread کردن نتیجهٔ `execute` یا دسترسی به `result[0]` بدون `.rows`.
