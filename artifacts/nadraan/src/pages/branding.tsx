import { useState } from "react";
import {
  useGetActiveOrganization,
  useUpdateOrganizationBranding,
  getGetActiveOrganizationQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { parseVatRateInput } from "@/lib/vat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Save, ShieldAlert } from "lucide-react";

type NoteMode = "default" | "custom" | "hidden";

function noteModeOf(invoiceNote: string | null | undefined): NoteMode {
  if (invoiceNote === "") return "hidden";
  if (invoiceNote === null || invoiceNote === undefined) return "default";
  return "custom";
}

export default function BrandingPage() {
  const { data, isLoading, isError } = useGetActiveOrganization();
  const qc = useQueryClient();
  const { toast } = useToast();

  const [form, setForm] = useState<Record<string, string>>({});
  const [noteMode, setNoteMode] = useState<NoteMode | null>(null);
  const [noteText, setNoteText] = useState<string | null>(null);

  const org = data ?? null;
  const isManager = org?.isManager ?? false;
  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const val = (key: string): string => form[key] ?? (org as unknown as Record<string, string | null>)?.[key] ?? "";
  const vatVal = (): string =>
    form["vatRate"] ?? (typeof org?.vatRate === "number" ? String(org.vatRate) : "");
  const currentNoteMode: NoteMode = noteMode ?? noteModeOf(org?.invoiceNote);
  const currentNoteText: string = noteText ?? (typeof org?.invoiceNote === "string" ? org.invoiceNote : "");

  const updateMut = useUpdateOrganizationBranding({
    mutation: {
      onSuccess() {
        toast({ title: "✅ برندینگ سازمان ذخیره شد" });
        qc.invalidateQueries({ queryKey: getGetActiveOrganizationQueryKey() });
      },
      onError(err: unknown) {
        const e = err as { response?: { data?: { error?: string } }; message?: string };
        const msg = e?.response?.data?.error || e?.message || "خطا در ذخیره برندینگ";
        toast({ title: "خطا در ذخیره", description: msg, variant: "destructive" });
      },
    },
  });

  if (isLoading) return <p role="status">در حال دریافت برندینگ سازمان...</p>;
  if (isError || !org) return <p role="alert">دریافت برندینگ سازمان ناموفق بود.</p>;

  function save() {
    if (!org) return;
    const parsedVat = parseVatRateInput(vatVal());
    if (!parsedVat.ok) {
      toast({ title: "نرخ مالیات نامعتبر است", description: parsedVat.error, variant: "destructive" });
      return;
    }
    const invoiceNote =
      currentNoteMode === "default" ? null : currentNoteMode === "hidden" ? "" : currentNoteText.trim() === "" ? null : currentNoteText;
    updateMut.mutate({
      id: org.id,
      data: {
        name: val("name").trim(),
        logoUrl: val("logoUrl").trim() === "" ? null : val("logoUrl").trim(),
        address: val("address").trim() === "" ? null : val("address").trim(),
        phone: val("phone").trim() === "" ? null : val("phone").trim(),
        economicId: val("economicId").trim() === "" ? null : val("economicId").trim(),
        footerText: val("footerText").trim() === "" ? null : val("footerText").trim(),
        signatureText: val("signatureText").trim() === "" ? null : val("signatureText").trim(),
        invoicePrefix: val("invoicePrefix").trim() === "" ? null : val("invoicePrefix").trim(),
        invoiceNote,
        vatRate: parsedVat.value,
      },
    });
  }

  const previewNote =
    currentNoteMode === "hidden"
      ? "(یادداشت پنهان است)"
      : currentNoteMode === "custom" && currentNoteText.trim() !== ""
        ? currentNoteText
        : "این سند سفارش ثبت‌شده است و فاکتور مالی قطعی نیست.";

  return (
    <div className="space-y-6 p-4 max-w-3xl" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold">سربرگ و برند سازمان</h1>
        <p className="text-muted-foreground mt-1">
          این اطلاعات در سربرگ و پاصفحه فاکتورهای سازمان فعال ({org.name}) چاپ می‌شود. شماره فاکتورها با پیشوند همین سازمان صادر می‌شود.
        </p>
      </div>

      {!isManager && (
        <Card className="border-amber-500/50">
          <CardContent className="flex items-center gap-2 pt-4">
            <ShieldAlert className="text-amber-500 shrink-0" />
            <p>فقط مدیر سازمان می‌تواند برندینگ را ویرایش کند — نقش شما در این سازمان «نماینده» است و فرم فقط خواندنی است.</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>اطلاعات سربرگ</CardTitle>
          <CardDescription>لوگو فقط با نشانی اینترنتی (URL) ثبت می‌شود؛ بارگذاری فایل در این نسخه نیست.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="branding-name">نام سازمان</Label>
            <Input id="branding-name" value={val("name")} disabled={!isManager} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="branding-logo">نشانی لوگو (URL)</Label>
            <Input id="branding-logo" dir="ltr" placeholder="https://example.com/logo.png" value={val("logoUrl")} disabled={!isManager} onChange={(e) => set("logoUrl", e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="branding-address">نشانی</Label>
            <Textarea id="branding-address" value={val("address")} disabled={!isManager} onChange={(e) => set("address", e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="branding-phone">تلفن</Label>
              <Input id="branding-phone" dir="ltr" value={val("phone")} disabled={!isManager} onChange={(e) => set("phone", e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="branding-economic">شناسه اقتصادی</Label>
              <Input id="branding-economic" dir="ltr" value={val("economicId")} disabled={!isManager} onChange={(e) => set("economicId", e.target.value)} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="branding-prefix">پیشوند شماره فاکتور</Label>
            <Input id="branding-prefix" dir="ltr" maxLength={12} placeholder="ORD-" value={val("invoicePrefix")} disabled={!isManager} onChange={(e) => set("invoicePrefix", e.target.value)} />
            <p className="text-xs text-muted-foreground">حداکثر ۱۲ نویسه؛ فقط حروف و عدد انگلیسی و ‎- _ . /‎، بدون فاصله. خالی یعنی پیشوند پیش‌فرض (ORD-). شماره هر سازمان جدا می‌شمرد.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>مالیات بر ارزش افزوده</CardTitle>
          <CardDescription>نرخ این سازمان؛ روی سفارش‌های جدید همین سازمان اعمال می‌شود.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="branding-vat-rate">نرخ مالیات بر ارزش افزوده (درصد)</Label>
            <Input
              id="branding-vat-rate"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step="any"
              dir="ltr"
              placeholder="۰"
              value={vatVal()}
              disabled={!isManager}
              onChange={(e) => set("vatRate", e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              عددی بین ۰ تا ۱۰۰؛ خالی یا صفر یعنی بدون مالیات. مالیات روی مبلغ پس از تخفیف حساب می‌شود و در فاکتور و
              گزارش فروش نمایش داده می‌شود. تغییر نرخ، فاکتورهای ثبت‌شده قبلی را عوض نمی‌کند.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>پاصفحه فاکتور</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="branding-footer">متن پاصفحه</Label>
            <Textarea id="branding-footer" value={val("footerText")} disabled={!isManager} onChange={(e) => set("footerText", e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="branding-signature">متن امضا / مهر</Label>
            <Input id="branding-signature" value={val("signatureText")} disabled={!isManager} onChange={(e) => set("signatureText", e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="branding-note-mode">یادداشت پایین فاکتور</Label>
            <select
              id="branding-note-mode"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={currentNoteMode}
              disabled={!isManager}
              onChange={(e) => setNoteMode(e.target.value as NoteMode)}
            >
              <option value="default">متن پیش‌فرض («فاکتور مالی قطعی نیست»)</option>
              <option value="custom">متن سفارشی</option>
              <option value="hidden">پنهان‌کردن یادداشت</option>
            </select>
            {currentNoteMode === "custom" && (
              <Textarea
                aria-label="متن سفارشی یادداشت فاکتور"
                value={currentNoteText}
                disabled={!isManager}
                onChange={(e) => setNoteText(e.target.value)}
              />
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>پیش‌نمایش سربرگ</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 border rounded-lg p-4 bg-white text-black">
          <div className="flex items-start gap-3">
            {val("logoUrl").trim() !== "" && (
              <img src={val("logoUrl")} alt="لوگوی سازمان" className="max-h-12 max-w-[120px] object-contain" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
            )}
            <div>
              <p className="text-lg font-bold">{val("name") || org.name}</p>
              <p className="font-semibold">فاکتور فروش</p>
            </div>
          </div>
          {val("address") && <p className="text-sm">نشانی: {val("address")}</p>}
          {val("phone") && <p className="text-sm">تلفن: {val("phone")}</p>}
          {val("economicId") && <p className="text-sm">شناسه اقتصادی: {val("economicId")}</p>}
          {val("footerText") && <p className="text-sm mt-2">{val("footerText")}</p>}
          <p className="text-sm mt-2">{previewNote}</p>
        </CardContent>
      </Card>

      <Button onClick={save} disabled={!isManager || updateMut.isPending} className="min-h-12">
        <Save className="ml-2 h-4 w-4" /> ذخیره برندینگ
      </Button>
    </div>
  );
}
