import { CurrencyInput } from "@/components/CurrencyInput";
import { Money } from "@/components/Money";
import { parseRial } from "@/lib/currency";
import { categoryStyle } from "@/lib/category-style";
import { useState, useMemo, useRef } from "react";
import {
  useListProducts, useCreateProduct, useUpdateProduct, useDeleteProduct,
  getListProductsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { canManageProducts } from "@/lib/permissions";
import { useToast } from "@/hooks/use-toast";
import { Plus, Search, Pencil, Trash2, Package, ChevronUp, ChevronDown, Camera, Upload, ImageOff } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Product } from "@workspace/api-client-react";

function n(v: number) { return v.toLocaleString("fa-IR"); }
const EMPTY = { name: "", code: "", category: "", pack: "", price: 0, costPrice: 0, unitsPerPack: 1, minStock: 10, stock: 0, image: "📦" };

// عکس واقعی به‌صورت data-URL شروع می‌شه؛ اگر نباشه یعنی همون کانونشن قدیمی (ایموجی متنی) هست
const isRealImage = (v?: string) => !!v && (v.startsWith("data:image") || v.startsWith("http"));

// فایل انتخاب‌شده رو روی کلاینت به یک JPEG فشرده (حداکثر ۴۸۰px عرض) تبدیل می‌کنه
// تا داخل ستون متنی image (بدون نیاز به اندپوینت آپلود جدا) قابل ذخیره باشه.
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 480 / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

type SortKey = "name" | "price" | "stock";
type SortDir = "asc" | "desc";

function SortIcon({ col, sortKey, sortDir }: { col: SortKey; sortKey: SortKey; sortDir: SortDir }) {
  if (sortKey !== col) return <ChevronUp size={11} className="opacity-25" aria-hidden="true" />;
  return sortDir === "asc" ? <ChevronUp size={11} className="text-primary" aria-hidden="true" /> : <ChevronDown size={11} className="text-primary" aria-hidden="true" />;
}

function Th({ label, col, sortKey, sortDir, onSort, className = "" }: { label: string; col?: SortKey; sortKey?: SortKey; sortDir?: SortDir; onSort?: (key: SortKey) => void; className?: string }) {
  return (
    <th
      aria-sort={col ? (sortKey === col ? (sortDir === "asc" ? "ascending" : "descending") : "none") : undefined}
      className={`text-right px-3 sm:px-4 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap ${col ? "select-none" : ""} ${className}`}
    >
      {col && onSort && sortKey && sortDir ? (
        <button type="button" onClick={() => onSort(col)} className="inline-flex items-center gap-1 cursor-pointer hover:text-foreground rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          {label}
          <SortIcon col={col} sortKey={sortKey} sortDir={sortDir} />
        </button>
      ) : (
        <span className="inline-flex items-center gap-1">{label}</span>
      )}
    </th>
  );
}

function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse bg-muted/50 rounded-lg ${className}`} />;
}

function StockBadge({ stock }: { stock: number }) {
  if (stock === 0) return <span className="text-xs font-medium text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full">ناموجود</span>;
  if (stock < 50)  return <span className="text-xs font-medium text-yellow-500 bg-yellow-500/10 border border-yellow-500/20 px-2 py-0.5 rounded-full">{n(stock)}</span>;
  return <span className="text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">{n(stock)}</span>;
}

// نمایش تصویر محصول: عکس واقعی (data-URL/URL) یا ایموجی قدیمی روی کاشی
// رنگی دسته — تا کارت‌ها یک‌شکل نباشند (PR-3k).
function ProductThumb({ image, name, category, size = "text-xl" }: { image?: string; name: string; category?: string; size?: string }) {
  if (isRealImage(image)) {
    return <img src={image} alt={name} className="w-8 h-8 rounded-md object-cover shrink-0 border border-border" />;
  }
  const style = categoryStyle(category);
  const glyph = image && image !== "📦" ? image : style.emoji;
  return <span className={`w-8 h-8 rounded-md shrink-0 flex items-center justify-center ${style.tile}`} role="img" aria-label={name}><span className={size}>{glyph}</span></span>;
}

export default function ProductsPage() {
  const { user } = useAuth();
  const canManage = canManageProducts(user?.role);
  const { data: raw, isLoading } = useListProducts();
  const qc = useQueryClient();
  const { toast } = useToast();

  const products: Product[] = Array.isArray(raw) ? raw : [];
  const [search, setSearch]         = useState("");
  const [catFilter, setCatFilter]   = useState("همه");
  const [modal, setModal]           = useState<"create" | "edit" | null>(null);
  const [editing, setEditing]       = useState<Product | null>(null);
  const [form, setForm]             = useState({ ...EMPTY });
  const [formErrors, setFormErrors] = useState<Partial<typeof EMPTY>>({});
  const [deleteId, setDeleteId]     = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState(false);
  const [sortKey, setSortKey]       = useState<SortKey>("name");
  const [sortDir, setSortDir]       = useState<SortDir>("asc");
  const [uploading, setUploading]   = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput   = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const modalOpener = useRef<HTMLButtonElement | null>(null);
  const deleteOpener = useRef<HTMLButtonElement | null>(null);
  const deleteCancel = useRef<HTMLButtonElement>(null);
  const deleteInFlight = useRef(false);
  const deleteSucceeded = useRef(false);

  function restoreFocus(opener: HTMLButtonElement | null) {
    // The actual clicked button matters (header vs empty state, distinct rows).
    // A filtered/removed/hidden opener may no longer accept focus.
    if (opener?.isConnected && !opener.disabled) {
      opener.focus();
      if (document.activeElement === opener) return;
    }
    searchInput.current?.focus();
  }

  const categories = useMemo(() => ["همه", ...new Set(products.map(p => p.category).filter(Boolean))], [products]);

  const sorted = useMemo(() => {
    const f = products.filter(p => {
      const matchCat = catFilter === "همه" || p.category === catFilter;
      const q = search.toLowerCase();
      const matchQ = !q || p.name.toLowerCase().includes(q) || (p.code ?? "").toLowerCase().includes(q);
      return matchCat && matchQ;
    });
    return [...f].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "name")  cmp = (a.name ?? "").localeCompare(b.name ?? "", "fa");
      if (sortKey === "price") cmp = a.price - b.price;
      if (sortKey === "stock") cmp = (a.stock ?? 0) - (b.stock ?? 0);
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [products, search, catFilter, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  }

  function validate() {
    const errs: Partial<typeof EMPTY> = {};
    if (!form.name.trim()) errs.name = "نام محصول الزامی است";
    if (!form.category.trim()) errs.category = "دسته‌بندی الزامی است";
    if (parseRial(String(form.price)) === null || parseRial(String(form.price))! <= 0) errs.price = 0;
    if (parseRial(String(form.costPrice)) === null) errs.costPrice = 0;
    if (!Number.isSafeInteger(Number(form.unitsPerPack)) || Number(form.unitsPerPack) < 1) errs.unitsPerPack = 0;
    if (!Number.isSafeInteger(Number(form.minStock)) || Number(form.minStock) < 0) errs.minStock = 0;
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  }

  const create = useCreateProduct({ mutation: {
    onSuccess() { toast({ title: "✅ محصول اضافه شد" }); qc.invalidateQueries({ queryKey: getListProductsQueryKey() }); setModal(null); },
    onError()   { toast({ title: "خطا در ذخیره", variant: "destructive" }); },
  }});
  const update = useUpdateProduct({ mutation: {
    onSuccess() { toast({ title: "✅ محصول ویرایش شد" }); qc.invalidateQueries({ queryKey: getListProductsQueryKey() }); setModal(null); },
    onError()   { toast({ title: "خطا در ذخیره", variant: "destructive" }); },
  }});
  const del = useDeleteProduct({ mutation: {
    onSuccess() {
      deleteInFlight.current = false;
      // The row may disappear only after invalidation/refetch; never restore
      // focus to the row that was successfully deleted.
      deleteSucceeded.current = true;
      setDeleteError(false);
      toast({ title: "محصول حذف شد" });
      qc.invalidateQueries({ queryKey: getListProductsQueryKey() });
      setDeleteId(null);
    },
    onError() {
      deleteInFlight.current = false;
      setDeleteError(true);
      toast({ title: "خطا در حذف", variant: "destructive" });
    },
  }});

  function openCreate(opener: HTMLButtonElement) {
    modalOpener.current = opener;
    setForm({ ...EMPTY }); setFormErrors({}); setEditing(null); setModal("create");
  }
  function openEdit(p: Product, opener: HTMLButtonElement) {
    modalOpener.current = opener;
    setForm({ name: p.name, code: p.code ?? "", category: p.category ?? "", pack: p.pack ?? "", price: p.price, costPrice: p.costPrice ?? 0, unitsPerPack: p.unitsPerPack ?? 1, minStock: p.minStock ?? 10, stock: p.stock ?? 0, image: p.image ?? "📦" });
    setFormErrors({}); setEditing(p); setModal("edit");
  }
  function openDelete(id: number, opener: HTMLButtonElement) {
    if (deleteInFlight.current || del.isPending) return;
    deleteOpener.current = opener;
    deleteSucceeded.current = false;
    setDeleteError(false);
    setDeleteId(id);
  }

  function closeDelete() {
    if (deleteInFlight.current || del.isPending) return;
    setDeleteError(false);
    setDeleteId(null);
  }

  function confirmDelete(event: React.MouseEvent<HTMLButtonElement>) {
    // Radix Action normally closes the controlled dialog on click. The
    // mutation owns closure instead, so failure leaves the same ID retryable.
    event.preventDefault();
    if (deleteId === null || deleteInFlight.current || del.isPending) return;
    deleteInFlight.current = true;
    setDeleteError(false);
    // Keep a focusable target inside the dialog while the action is disabled.
    // Cancel is announced unavailable and its click is guarded until settled.
    deleteCancel.current?.focus();
    del.mutate({ id: deleteId });
  }

  function submit() {
    if (!validate()) return;
    const data = { ...form, price: parseRial(String(form.price))!, costPrice: parseRial(String(form.costPrice))!, unitsPerPack: Number(form.unitsPerPack), minStock: Number(form.minStock), stock: Number(form.stock) };
    modal === "create" ? create.mutate({ data }) : editing && update.mutate({ id: editing.id, data });
  }
  const F = (k: keyof typeof form, v: string) => { setForm(f => ({ ...f, [k]: v })); setFormErrors(e => ({ ...e, [k]: undefined })); };

  async function handleImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // اجازه بده همون فایل دوباره هم قابل انتخاب باشه
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await compressImage(file);
      F("image", dataUrl);
    } catch {
      toast({ title: "خطا در پردازش عکس", variant: "destructive" });
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="p-4 sm:p-6 pb-24 lg:pb-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-base sm:text-lg font-bold">کاتالوگ محصولات</h1>
          <p className="text-xs text-muted-foreground mt-0.5">{`${n(sorted.length)} محصول`}</p>
        </div>
        {canManage && (
          <button onClick={e => openCreate(e.currentTarget)} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-primary text-white text-sm font-medium hover:opacity-90 transition shadow-sm min-h-[40px]">
            <Plus size={15} aria-hidden />
            <span className="hidden sm:inline">محصول جدید</span>
            <span className="sm:hidden">جدید</span>
          </button>
        )}
      </div>

      {/* Search + category filter */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1 sm:max-w-xs">
          <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <input ref={searchInput} type="search" placeholder="نام یا کد محصول..." value={search} onChange={e => setSearch(e.target.value)}
            className="w-full pr-8 pl-3 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition" />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
          {categories.map(c => (
            <button key={c} onClick={() => setCatFilter(c)}
              className={["px-3 py-2 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 transition-all min-h-[38px]",
                catFilter === c ? "bg-primary text-white border-primary" : "border-border text-muted-foreground hover:border-primary/40"].join(" ")}>
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-card-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[600px]">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-border bg-muted/50 backdrop-blur-sm">
                <Th label="محصول" col="name" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <Th label="کد" />
                <Th label="دسته" />
                <Th label="بسته‌بندی" />
                <Th label="قیمت (ریال)" col="price" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                <Th label="موجودی" col="stock" sortKey={sortKey} sortDir={sortDir} onSort={toggleSort} />
                {canManage && <th className="px-3 sm:px-4 py-3 w-[116px] min-w-[116px] text-right text-xs font-semibold text-muted-foreground whitespace-nowrap">عملیات</th>}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={canManage ? 7 : 6} className="p-4"><div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div></td></tr>
              ) : sorted.length === 0 ? (
                <tr><td colSpan={canManage ? 7 : 6}>
                  <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
                    <Package size={40} className="opacity-20" />
                    <span className="text-sm">{search ? "محصولی یافت نشد" : "کاتالوگ خالی است"}</span>
                    {!search && canManage && <button onClick={e => openCreate(e.currentTarget)} className="text-xs text-primary hover:underline">اولین محصول را اضافه کنید ←</button>}
                  </div>
                </td></tr>
              ) : sorted.map(p => (
                <tr key={p.id} className="border-b border-border/50 hover:bg-muted/20 transition-colors group">
                  <td className="px-3 sm:px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <ProductThumb image={p.image ?? undefined} name={p.name} category={p.category} />
                      <span className="font-medium text-sm leading-snug line-clamp-2 max-w-[140px]">{p.name}</span>
                    </div>
                  </td>
                  <td className="px-3 sm:px-4 py-3 font-mono text-xs text-muted-foreground whitespace-nowrap">{p.code}</td>
                  <td className="px-3 sm:px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">{p.category}</td>
                  <td className="px-3 sm:px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">{p.pack}</td>
                  <td className="px-3 sm:px-4 py-3 font-bold text-sm whitespace-nowrap tabular-nums"><Money value={p.price} /></td>
                  <td className="px-3 sm:px-4 py-3 whitespace-nowrap"><StockBadge stock={p.stock ?? 0} /></td>
                  {canManage && (
                    <td className="px-3 sm:px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1 justify-end">
                        <button onClick={e => openEdit(p, e.currentTarget)} className="min-w-[40px] min-h-[40px] shrink-0 flex items-center justify-center rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors" aria-label="ویرایش"><Pencil size={15} /></button>
                        <button onClick={e => openDelete(p.id, e.currentTarget)} className="min-w-[40px] min-h-[40px] shrink-0 flex items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors" aria-label="حذف"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!isLoading && sorted.length > 0 && (
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-border bg-muted/20 text-xs text-muted-foreground">
            <span>{`${n(sorted.length)} محصول`}</span>
            <span>{`موجودی ناموجود: ${n(sorted.filter(p => (p.stock ?? 0) === 0).length)} قلم`}</span>
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      <Dialog open={modal !== null} onOpenChange={open => { if (!open) setModal(null); }}>
        <DialogContent dir="rtl" className="sm:max-w-md" onCloseAutoFocus={event => {
          event.preventDefault();
          restoreFocus(modalOpener.current);
          modalOpener.current = null;
        }}>
          <DialogHeader>
            <DialogTitle>{modal === "create" ? "محصول جدید" : "ویرایش محصول"}</DialogTitle>
            <DialogDescription className="sr-only">
              {modal === "create" ? "اطلاعات محصول جدید را وارد کنید." : "اطلاعات محصول را ویرایش کنید."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {/* Image upload */}
            <div>
              <label className="block text-xs font-medium mb-1.5 text-muted-foreground">عکس محصول</label>
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-lg border border-input bg-muted/30 flex items-center justify-center overflow-hidden shrink-0">
                  {uploading ? (
                    <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  ) : isRealImage(form.image) ? (
                    <img src={form.image} alt="پیش‌نمایش" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-2xl" role="img">{form.image && form.image !== "📦" ? form.image : categoryStyle(form.category).emoji}</span>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 flex-1">
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => cameraInput.current?.click()}
                      className="flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg border border-input text-xs font-medium hover:bg-muted/30 transition min-h-[38px]">
                      <Camera size={13} /> از گوشی
                    </button>
                    <button type="button" onClick={() => fileInput.current?.click()}
                      className="flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg border border-input text-xs font-medium hover:bg-muted/30 transition min-h-[38px]">
                      <Upload size={13} /> از سیستم
                    </button>
                  </div>
                  {isRealImage(form.image) && (
                    <button type="button" onClick={() => F("image", "📦")}
                      className="flex items-center justify-center gap-1 text-xs text-destructive hover:underline">
                      <ImageOff size={12} /> حذف عکس
                    </button>
                  )}
                </div>
              </div>
              <input ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={handleImageFile} className="hidden" />
              <input ref={fileInput} type="file" accept="image/*" onChange={handleImageFile} className="hidden" />
            </div>

            <Field label="نام محصول *" error={formErrors.name}>
              <input value={form.name} onChange={e => F("name", e.target.value)} className={inp(!!formErrors.name)} placeholder="مثلاً: آبنبات کپسولی" />
            </Field>
            <Field label="دسته‌بندی *" error={formErrors.category}>
              <input value={form.category} onChange={e => F("category", e.target.value)} className={inp(!!formErrors.category)} placeholder="آبنبات" />
            </Field>
            <Field label="بسته‌بندی">
              <input value={form.pack} onChange={e => F("pack", e.target.value)} className={inp(false)} placeholder="بسته ۳۰ عددی" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="قیمت (ریال) *">
                <CurrencyInput aria-label="قیمت محصول" value={form.price} onChange={value => F("price", value)} className={inp(false)} />
              </Field>
              <Field label="قیمت خرید (ریال)"><CurrencyInput aria-label="قیمت خرید" value={form.costPrice} onChange={v => F("costPrice", v)} /></Field>
              <Field label="تعداد در کارتن"><input aria-label="تعداد در کارتن" type="number" min="1" step="1" value={form.unitsPerPack} onChange={e => F("unitsPerPack", e.target.value)} className={inp(false)} /></Field>
              <Field label="حداقل موجودی"><input aria-label="حداقل موجودی" type="number" min="0" step="1" value={form.minStock} onChange={e => F("minStock", e.target.value)} className={inp(false)} /></Field>
              <Field label="موجودی">
                <input type="number" min="0" value={form.stock} onChange={e => F("stock", e.target.value)} className={inp(false)} dir="ltr" />
              </Field>
            </div>
          </div>
          <DialogFooter className="pt-4 border-t border-border">
            <button type="button" onClick={() => setModal(null)} className="px-4 py-2.5 text-sm rounded-lg border border-border text-muted-foreground hover:bg-muted/20 transition-colors min-h-[40px]">انصراف</button>
            <button type="button" onClick={submit} disabled={create.isPending || update.isPending} className="px-5 py-2.5 text-sm rounded-lg bg-primary text-white hover:opacity-90 disabled:opacity-50 transition-opacity font-medium min-h-[40px]">
              {create.isPending || update.isPending ? "در حال ذخیره..." : "ذخیره"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <AlertDialog open={deleteId !== null} onOpenChange={open => { if (!open) closeDelete(); }}>
        <AlertDialogContent
          dir="rtl"
          className="sm:max-w-md"
          onEscapeKeyDown={event => {
            if (deleteInFlight.current || del.isPending) event.preventDefault();
          }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            restoreFocus(deleteSucceeded.current ? null : deleteOpener.current);
            deleteOpener.current = null;
            deleteSucceeded.current = false;
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>حذف محصول</AlertDialogTitle>
            <AlertDialogDescription>
              این محصول از کاتالوگ حذف می‌شود. این عمل غیرقابل بازگشت است.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-destructive">خطا در حذف. دوباره تلاش کنید یا انصراف دهید.</p>
          )}
          {del.isPending && <p role="status" className="text-sm text-muted-foreground">در حال حذف محصول؛ لطفاً منتظر بمانید.</p>}
          <AlertDialogFooter>
            <AlertDialogCancel
              ref={deleteCancel}
              aria-disabled={del.isPending}
              className="aria-disabled:opacity-50 aria-disabled:cursor-not-allowed"
              onClick={event => { if (deleteInFlight.current || del.isPending) event.preventDefault(); }}
            >انصراف</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={del.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {del.isPending ? "در حال حذف..." : "حذف محصول"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const inp = (hasError: boolean) => `w-full px-3 py-2.5 rounded-lg border ${hasError ? "border-destructive focus:ring-destructive/30" : "border-input focus:ring-primary/30 focus:border-primary"} bg-background text-sm focus:outline-none focus:ring-2 transition`;

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium mb-1.5 text-muted-foreground">{label}</label>
      {children}
      {error && <p className="text-xs text-destructive mt-1">{error}</p>}
    </div>
  );
}