import { useState } from "react";
import { useLocation, useParams } from "wouter";
import { useGetOrderInvoice } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { InvoicePrint, getInvoicePrintState } from "@/components/InvoicePrint";
import { ArrowRight, Printer } from "lucide-react";

/**
 * صفحه اختصاصی چاپ فاکتور (PR-2) — بدون نوار کناری؛ فقط سربرگ فاکتور و دکمه چاپ.
 * مسیر: /orders/:id/invoice
 */
export default function InvoicePage() {
  const params = useParams();
  const id = Number(params.id);
  const [, navigate] = useLocation();
  const [a4, setA4] = useState(false);
  const invoice = useGetOrderInvoice(id);

  if (!Number.isSafeInteger(id) || id < 1) return <p role="alert">شناسه فاکتور نامعتبر است.</p>;
  if (invoice.isLoading) return <p role="status">در حال دریافت فاکتور...</p>;
  const data = invoice.data?.order;
  const organization = invoice.data?.organization ?? null;
  if (invoice.isError || !data || typeof data.total !== "number") {
    return (
      <div className="p-4 space-y-4" dir="rtl">
        <p role="alert">دریافت فاکتور ناموفق بود.</p>
        <Button variant="link" onClick={() => invoice.refetch()}>تلاش مجدد</Button>
        <Button variant="outline" onClick={() => navigate("/orders")}>بازگشت به لیست فاکتورها</Button>
      </div>
    );
  }
  const state = getInvoicePrintState(data);
  const cannotPrint = state.cannotPrint;

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <div className="print:hidden flex flex-wrap items-center gap-3 p-4 border-b">
        <Button variant="outline" onClick={() => navigate("/orders")}>
          <ArrowRight className="ml-2 h-4 w-4" /> بازگشت به لیست فاکتورها
        </Button>
        <span>رول حرارتی ۸۰ میلی‌متری</span>
        <Switch dir="ltr" aria-label="برگه استاندارد A4 (فاکتور رسمی)" checked={a4} onCheckedChange={setA4} />
        <span>برگه استاندارد A4 (فاکتور رسمی)</span>
        <Button className="min-h-12" disabled={cannotPrint} onClick={() => window.print()}>
          <Printer className="ml-2 h-4 w-4" /> ارسال به چاپگر
        </Button>
        {cannotPrint && (
          <p role="alert" className="text-destructive text-sm">چاپ مسدود است: جزئیات مالی فاکتور با اقلام آن سازگار نیست یا اقلام دریافت نشده است.</p>
        )}
      </div>
      <div className="p-4 flex justify-center">
        <InvoicePrint order={data} organization={organization} a4={a4} previewOpen />
      </div>
    </div>
  );
}
