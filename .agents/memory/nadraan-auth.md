# Nadraan auth flow

- توکن JWT در `localStorage` با کلید `nadraan_token` ذخیره می‌شود.
- توکن در زمان بوت از طریق `setAuthTokenGetter` به کلاینت API تزریق می‌شود.
- `ApiError` باید از ایندکس `api-client-react` اکسپورت شود تا صفحات بتوانند خطای API را بگیرند.
