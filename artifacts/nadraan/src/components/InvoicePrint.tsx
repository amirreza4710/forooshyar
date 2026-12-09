import type { Order, OrderItem, Organization, ReturnedItem } from "@workspace/api-client-react";
import { hasVat, vatRowLabel } from "@/lib/vat";
import "./OrderDetail.css";

/**
 * قالب چاپ فاکتور فروش (PR-2) — سربرگ سازمان، جدول فشرده اقلام، پاصفحه و امضا.
 * هم در دیالوگ پیش‌نمایش OrderDetail و هم در صفحه اختصاصی چاپ فاکتور استفاده می‌شود.
 * چاپ: A4 و رول حرارتی ۸۰ میلی‌متری؛ استایل چاپ در OrderDetail.css است و
 * نوار کناری/دکمه‌ها را پنهان می‌کند. سربرگ/پاصفحه مرورگر دست کاربر است و
 * قالب خودش خط URL/تاریخ اضافه نمی‌کند.
 */

export const DEFAULT_INVOICE_NOTE =
  "این سند سفارش ثبت‌شده است و فاکتور مالی قطعی نیست.";

/** یادداشت پایین فاکتور: null/undefined یعنی پیش‌فرض، "" یعنی پنهان، بقیه یعنی متن سفارشی. */
export function resolveInvoiceNoteText(
  organization: Organization | null | undefined,
): string | null {
  if (!organization || organization.invoiceNote === undefined || organization.invoiceNote === null) {
    return DEFAULT_INVOICE_NOTE;
  }
  if (organization.invoiceNote === "") return null;
  return organization.invoiceNote;
}

export function formatItemQuantity(qty: number, pack?: string | null, unitsPerPack?: number | null): string {
  const upp = unitsPerPack && unitsPerPack > 1 ? unitsPerPack : 1;
  const unitName = pack?.trim() || "عدد";

  if (upp <= 1 || unitName === "عدد") {
    return `${qty.toLocaleString("fa-IR")} عدد`;
  }

  const packsCount = Math.floor(qty / upp);
  const remainder = qty % upp;

  if (packsCount > 0 && remainder > 0) {
    return `${packsCount.toLocaleString("fa-IR")} ${unitName} + ${remainder.toLocaleString("fa-IR")} عدد خرد (${upp.toLocaleString("fa-IR")} عددی)`;
  }
  if (packsCount > 0) {
    return `${packsCount.toLocaleString("fa-IR")} ${unitName} (${upp.toLocaleString("fa-IR")} عددی)`;
  }
  return `${qty.toLocaleString("fa-IR")} عدد (${upp.toLocaleString("fa-IR")} عددی در هر ${unitName})`;
}

export interface InvoicePrintState {
  items: OrderItem[] | null;
  returnedItems: ReturnedItem[];
  returnedAmount: number;
  hasUnexplainedAdjustment: boolean;
  hasInconsistentReturns: boolean;
  cannotPrint: boolean;
}

/** وضعیت مالی فاکتور برای قفل چاپ — همان منطق قبلی OrderDetail. */
export function getInvoicePrintState(order: Order): InvoicePrintState {
  const items = Array.isArray(order.items) ? (order.items as OrderItem[]) : null;
  const returnedAmount = order.returnedAmount ?? 0;
  const returnedItems = Array.isArray(order.returnedItems)
    ? (order.returnedItems as ReturnedItem[])
    : [];
  // هویت مالی فاکتور با مالیات (Fix B): total = subtotal - discount + vatAmount - returnedAmount.
  // مرجوعی VAT-inclusive است (قیمت مؤثر مرجوعی از total شامل مالیات می‌آید)، پس یک کسر واحد می‌ماند.
  // vatAmount برای سفارش‌های قدیمی/بدون مالیات ۰ است و هویت دقیقاً مثل قبل می‌ماند.
  const vatAmount = order.vatAmount ?? 0;
  const unexplainedDiff = (order.subtotal ?? 0) - (order.discount ?? 0) + vatAmount - returnedAmount - order.total;
  const hasUnexplainedAdjustment =
    typeof order.subtotal === "number" && typeof order.discount === "number" && unexplainedDiff !== 0;
  const hasInconsistentReturns =
    returnedItems.length > 0 &&
    returnedItems.reduce((sum, item) => sum + item.qty * item.price, 0) !== returnedAmount;
  return {
    items,
    returnedItems,
    returnedAmount,
    hasUnexplainedAdjustment,
    hasInconsistentReturns,
    cannotPrint: !items || hasUnexplainedAdjustment || hasInconsistentReturns,
  };
}

function formatJalali(dateStr?: string): string {
  if (!dateStr) return "دریافت نشده";
  try {
    const d = new Date(dateStr);
    return (
      d.toLocaleDateString("fa-IR") +
      " — " +
      d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })
    );
  } catch {
    return dateStr;
  }
}

export function InvoicePrint({
  order,
  organization,
  a4,
  previewOpen,
}: {
  order: Order;
  organization: Organization | null;
  a4: boolean;
  previewOpen?: boolean;
}) {
  const state = getInvoicePrintState(order);
  const { items, returnedItems, returnedAmount } = state;
  const note = resolveInvoiceNoteText(organization);
  const orgName = organization?.name ?? "فروشیار پلاس";

  return (
    <section
      id="order-print"
      dir="rtl"
      className={`${a4 ? "a4-receipt" : "thermal-receipt"} ${previewOpen ? "receipt-preview-paper" : ""} space-y-4`}
    >
      <header className="space-y-2">
        <div className="invoice-header">
          {organization?.logoUrl && (
            <img
              src={organization.logoUrl}
              alt="لوگوی سازمان"
              className="invoice-logo"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
          )}
          <div>
            <h2 className="text-xl font-bold">{orgName}</h2>
            <p className="font-semibold">فاکتور فروش {order.code ? `— ${order.code}` : ""}</p>
          </div>
        </div>
        {organization?.address && <p className="whitespace-pre-wrap break-words">نشانی: {organization.address}</p>}
        {organization?.phone && <p>تلفن: <bdi dir="ltr">{organization.phone}</bdi></p>}
        {organization?.economicId && <p>شناسه اقتصادی: <bdi dir="ltr">{organization.economicId}</bdi></p>}
        <p>{order.customerName}</p>
        {order.customerPhone && <p>تلفن مشتری: <bdi dir="ltr">{order.customerPhone}</bdi></p>}
        {order.customerAddress && <p className="whitespace-pre-wrap break-words">نشانی مشتری: {order.customerAddress}</p>}
        <p>شناسه سفارش: {order.id} — شناسه مشتری: {order.customerId}{order.visitId ? ` — ویزیت: ${order.visitId}` : ""}</p>
        <p>وضعیت: {order.status} — نماینده: {order.repName}</p>
        <p>تاریخ: {formatJalali(order.createdAt)}</p>
        {order.paymentMethod && <p>روش پرداخت: {order.paymentMethod}</p>}
      </header>

      {state.hasUnexplainedAdjustment && (
        <>
          <h3 className="font-semibold">اقلام ثبت اولیه سفارش</h3>
          <p role="alert" className="text-destructive">جزئیات تعدیل با مبلغ نهایی پس از تخفیف و مرجوعی سازگار نیست. پیش از چاپ، حواله و مرجوعی را بررسی کنید.</p>
        </>
      )}

      {items ? (
        <table className="invoice-table">
          <thead>
            <tr>
              <th>ردیف</th>
              <th>کالا</th>
              <th>تعداد</th>
              <th>قیمت واحد</th>
              <th>جمع</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={index}>
                <td>{(index + 1).toLocaleString("fa-IR")}</td>
                <td>{item.productName}{item.isBonus ? " — اشانتیون" : ""}</td>
                <td>{formatItemQuantity(item.qty, item.pack, item.unitsPerPack)}</td>
                <td>{item.price.toLocaleString("fa-IR")}</td>
                <td>{(item.qty * item.price).toLocaleString("fa-IR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p role="alert">اقلام سفارش دریافت نشده است؛ برای چاپ دوباره تلاش کنید.</p>
      )}

      {returnedItems.length > 0 && (
        <section aria-label="اقلام مرجوعی حین تحویل" className="space-y-2">
          <h3 className="font-semibold">اقلام مرجوعی حین تحویل</h3>
          <table className="invoice-table">
            <thead>
              <tr>
                <th>کالا</th>
                <th>تعداد مرجوعی</th>
                <th>مبلغ کسرشده</th>
              </tr>
            </thead>
            <tbody>
              {returnedItems.map((item, index) => (
                <tr key={index}>
                  <td>{item.productName}</td>
                  <td>تعداد مرجوعی: {formatItemQuantity(item.qty, item.pack, item.unitsPerPack)}</td>
                  <td>مبلغ کسرشده: {(item.qty * item.price).toLocaleString("fa-IR")} ریال</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {state.hasInconsistentReturns && (
        <p role="alert" className="text-destructive">جمع اقلام مرجوعی با مبلغ کسرشده سازگار نیست؛ پیش از چاپ، جزئیات حواله را بررسی کنید.</p>
      )}

      <div className="rounded border p-3 space-y-2" aria-label="اطلاعات مالی سفارش">
        {order.subtotal !== undefined && <p>جمع پیش از تخفیف: {order.subtotal.toLocaleString("fa-IR")} ریال</p>}
        {order.discount !== undefined && <p>تخفیف: {order.discount.toLocaleString("fa-IR")} ریال</p>}
        {hasVat(order) && (
          <p>
            {vatRowLabel(order.vatRate)}: {(order.vatAmount ?? 0).toLocaleString("fa-IR")} ریال
          </p>
        )}
        <p className="font-bold">مبلغ کل: {order.total.toLocaleString("fa-IR")} ریال</p>
        {returnedAmount > 0 && (
          <>
            <p className="text-destructive">کسر مبلغ مرجوعی: −{returnedAmount.toLocaleString("fa-IR")} ریال</p>
            <p className="font-bold">مبلغ نهایی قابل دریافت: {order.total.toLocaleString("fa-IR")} ریال</p>
          </>
        )}
      </div>

      <footer className="space-y-3">
        {organization?.footerText && <p className="whitespace-pre-wrap break-words">{organization.footerText}</p>}
        <div className="invoice-signatures">
          <div className="invoice-signature-box">
            <span>امضای فروشنده / مهر سازمان</span>
            {organization?.signatureText && <strong>{organization.signatureText}</strong>}
          </div>
          <div className="invoice-signature-box">
            <span>امضای مشتری</span>
          </div>
        </div>
        {note && <p>{note}</p>}
      </footer>
    </section>
  );
}
