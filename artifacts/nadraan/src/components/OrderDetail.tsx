import { useGetOrderInvoice } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { InvoicePrint, getInvoicePrintState, formatItemQuantity } from "./InvoicePrint";
import "./OrderDetail.css";

export { formatItemQuantity };

export function OrderDetail({ id }: { id: number }) {
  const invoice = useGetOrderInvoice(id);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [a4, setA4] = useState(false);
  if (invoice.isLoading) return <p role="status">در حال دریافت سفارش...</p>;
  const data = invoice.data?.order;
  const organization = invoice.data?.organization ?? null;
  if (invoice.isError || !data || typeof data.total !== "number") return <p role="alert">دریافت جزئیات سفارش ناموفق بود. <Button variant="link" onClick={() => invoice.refetch()}>تلاش مجدد</Button></p>;
  const state = getInvoicePrintState(data);
  const cannotPrint = state.cannotPrint;
  const receipt = <InvoicePrint order={data} organization={organization} a4={a4} previewOpen={previewOpen} />;
  return <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
    {!previewOpen && receipt}
    <DialogTrigger asChild><Button className="print-hide print:hidden mt-4" disabled={cannotPrint}>پیش‌نمایش چاپ</Button></DialogTrigger>
    {previewOpen && <DialogContent dir="rtl" className="receipt-preview-dialog w-[calc(100%-2rem)] max-w-5xl">
      <DialogHeader className="print:hidden"><DialogTitle>پیش‌نمایش چاپ</DialogTitle><DialogDescription>قالب کاغذ را انتخاب و حاشیه‌ها را در تنظیمات چاپگر بررسی کنید.</DialogDescription></DialogHeader>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <span>رول حرارتی ۸۰ میلی‌متری خودرو</span>
        <Switch dir="ltr" aria-label="برگه استاندارد A4 (فاکتور رسمی)" checked={a4} onCheckedChange={setA4} />
        <span>برگه استاندارد A4 (فاکتور رسمی)</span>
        <Button className="min-h-12" disabled={cannotPrint} onClick={() => window.print()}>ارسال به چاپگر</Button>
        <Button variant="outline" className="min-h-12" disabled={cannotPrint} onClick={() => window.open(`/orders/${id}/invoice`, "_blank", "noopener,noreferrer")}>مشاهده صفحه چاپ فاکتور</Button>
      </div>
      <div className="receipt-preview-stage rounded-lg bg-slate-200 dark:bg-slate-950 p-4 overflow-auto">{receipt}</div>
    </DialogContent>}
  </Dialog>;
}
