// قدم ۱ جریان ثبت سفارش — کاتالوگ و انتخاب محصولات.
// جریان کامل مرحله‌ای است: کاتالوگ (/new-order) → سبد (/new-order/cart) →
// مشتری (/new-order/customer) → تایید (/new-order/review)؛ وضعیت مشترک در
// OrderDraftContext و ماندگاری در sessionStorage است.
export { default } from "./new-order/steps/ProductsStep";
