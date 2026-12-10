// قدم ۱ — کاتالوگ و انتخاب محصولات و تعداد.
// URL منبع حقیقت visitId است: با ورود (?visitId=) آن را در draft می‌گذاریم و
// بدون آن، visitId کهنه draft پاک می‌شود تا سفارش تازه به ویزیت قبلی قفل نشود.
import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { Search, Plus, Minus, Package } from "lucide-react";
import { Money } from "@/components/Money";
import { useListProducts } from "@workspace/api-client-react";
import { useOrderDraft, useOrderTotals, useOrderVisit } from "../OrderDraftContext";
import { readVisitId } from "@/lib/visit-order";
import { StickyOrderCTA } from "../StickyOrderCTA";
import { cartHref } from "../OrderStepper";
import { ProductThumb, StepShell, n } from "./shared";

export default function ProductsStep() {
  const [, navigate] = useLocation();
  const routeSearch = useSearch();
  const urlVisitId = readVisitId(routeSearch);

  const draft = useOrderDraft();
  const { cart, addToCart, updateQty, setVisitId } = draft;
  const { visitId, visitRequested, connectedVisit, visit } = useOrderVisit();
  const { total, totalItemsCount } = useOrderTotals();

  // همگام‌سازی visitId از URL به draft در ورود به قدم.
  useEffect(() => {
    setVisitId(urlVisitId);
    // فقط در ورود به قدم؛ تغییر URL در همین قدم رخ نمی‌دهد.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: productsRaw, isLoading: productsLoading, isError: productsError, refetch: retryProducts } = useListProducts();

  const invalidProducts =
    productsError ||
    (productsRaw !== undefined &&
      (!Array.isArray(productsRaw) ||
        productsRaw.some(
          (p) =>
            !p ||
            !Number.isSafeInteger(p.id) ||
            p.id <= 0 ||
            typeof p.name !== "string" ||
            typeof p.price !== "number" ||
            !Number.isFinite(p.price) ||
            p.price < 0 ||
            (p.stock != null &&
              (typeof p.stock !== "number" || !Number.isFinite(p.stock) || p.stock < 0)) ||
            [p.code, p.category, p.image, p.pack].some(
              (value) => value != null && typeof value !== "string"
            )
        )));
  const products = !invalidProducts && Array.isArray(productsRaw) ? productsRaw : [];

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("همه");

  const cartMap = useMemo(() => new Map(cart.map((c) => [c.productId, c])), [cart]);
  const categories = useMemo(
    () => ["همه", ...new Set(products.map((p) => p.category).filter(Boolean))],
    [products]
  );
  const filteredProducts = useMemo(
    () =>
      products.filter((p) => {
        const matchCat = category === "همه" || p.category === category;
        const matchSearch =
          !search ||
          p.name.toLowerCase().includes(search.toLowerCase()) ||
          (p.code ?? "").toLowerCase().includes(search.toLowerCase());
        return matchCat && matchSearch;
      }),
    [products, search, category]
  );

  const goToCart = () => navigate(cartHref(visitId));

  return (
    <StepShell
      step={1}
      visitId={visitId}
      title="ثبت سفارش جدید"
      subtitle={
        productsLoading
          ? "در حال بارگذاری کاتالوگ..."
          : invalidProducts
            ? "کاتالوگ دریافت نشد"
            : `${n(products.length)} محصول در کاتالوگ`
      }
    >
      {visitRequested && (
        <div className="mb-4 rounded-xl border border-border bg-card p-3 text-sm">
          {visit.isLoading ? (
            "در حال بررسی ویزیت..."
          ) : connectedVisit ? (
            `متصل به ویزیت ${visit.data?.code}`
          ) : (
            <p role="alert">
              ویزیت نامعتبر، بسته، دارای سفارش یا متعلق به مشتری دیگری است.{" "}
              {visit.isError && <button onClick={() => visit.refetch()}>تلاش مجدد</button>}
            </p>
          )}
        </div>
      )}
      {invalidProducts && (
        <p role="alert" className="mb-4 text-destructive">
          دریافت محصولات ناموفق بود. <button onClick={() => retryProducts()}>تلاش مجدد</button>
        </p>
      )}

      {/* جستجو + چیپ دسته‌بندی */}
      <div className="mb-4 space-y-3">
        <div className="relative">
          <Search
            size={14}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            placeholder="جستجوی نام یا کد محصول..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="جستجوی محصول"
            className="w-full min-h-12 rounded-xl border border-input bg-background py-2 pr-8 pl-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div
          className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
          role="group"
          aria-label="دسته‌بندی محصولات"
        >
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors min-h-10 ${
                category === c
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* گرید محصولات */}
      {productsLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3" role="status" aria-label="در حال بارگذاری کاتالوگ">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="animate-pulse bg-muted/50 rounded-2xl h-48" />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
          <Package size={44} className="opacity-20" />
          <span className="text-sm">محصولی یافت نشد</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
          {filteredProducts.map((p) => {
            const inCart = cartMap.get(p.id);
            const stock = p.stock ?? 0;
            const outOfStock = stock <= 0;
            return (
              <div
                key={p.id}
                className={[
                  "group relative flex flex-col justify-between text-right p-3 rounded-2xl border transition-all duration-200",
                  inCart
                    ? "border-primary bg-primary/[0.03] ring-1 ring-primary shadow-sm"
                    : outOfStock
                      ? "border-border/60 bg-card/60 opacity-60"
                      : "border-card-border bg-card hover:border-primary/40 hover:shadow-md",
                ].join(" ")}
              >
                {inCart && (
                  <span className="absolute top-2 left-2 z-10 w-6 h-6 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold shadow">
                    {inCart.qty}
                  </span>
                )}
                <div>
                  <ProductThumb image={p.image ?? undefined} name={p.name} category={p.category} />
                  <h3 className="text-xs font-semibold leading-snug line-clamp-2 mt-1.5 text-foreground" title={p.name}>
                    {p.name}
                  </h3>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground mt-1">
                    <span className="truncate">{p.pack || p.category}</span>
                    {p.code && <span className="font-mono text-[10px]">{p.code}</span>}
                  </div>
                </div>
                <div className="mt-3 pt-2 border-t border-border/50">
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-xs font-bold text-primary">
                      <Money value={p.price} />
                    </span>
                    {outOfStock ? (
                      <span className="text-[10px] font-medium text-destructive bg-destructive/10 px-1.5 py-0.5 rounded">
                        ناموجود
                      </span>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">موجودی: {n(stock)}</span>
                    )}
                  </div>
                  {inCart ? (
                    <div className="flex items-center justify-between gap-1 bg-muted/40 rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => updateQty(p.id, -1)}
                        className="min-h-12 min-w-12 rounded-md border border-border bg-background flex items-center justify-center hover:bg-muted active:scale-95 transition"
                        aria-label={`کاهش ${p.name}`}
                      >
                        <Minus size={16} />
                      </button>
                      <span className="text-sm font-bold font-mono px-1">{inCart.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(p.id, 1)}
                        className="min-h-12 min-w-12 rounded-md border border-border bg-background flex items-center justify-center hover:bg-muted active:scale-95 transition"
                        aria-label={`افزایش ${p.name}`}
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addToCart(p)}
                      disabled={outOfStock}
                      className="w-full min-h-12 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-white font-medium text-xs transition disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-1"
                    >
                      <Plus size={13} />
                      <span>افزودن به سبد</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <StickyOrderCTA
        label={`مشاهده سبد · ${n(totalItemsCount)} قلم`}
        amount={totalItemsCount > 0 ? total : undefined}
        disabled={cart.length === 0}
        disabledReason="اول یک کالا به سبد اضافه کنید"
        onClick={goToCart}
      />
    </StepShell>
  );
}
