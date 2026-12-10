// وضعیت مشترک جریان ثبت سفارش (بازطراحی مرحله‌ای).
// همه مراحل (/new-order، /cart، /customer، /review) همین draft را می‌خوانند
// و می‌نویسند؛ با رفتن به مرحله قبل یا رفرش صفحه هیچ داده‌ای از دست نمی‌رود.
// ذخیره در sessionStorage با کلید نسخه‌دار است: بعد از ثبت موفق یا خروج پاک
// می‌شود و رفرش روز بعد سبد کهنه را برنمی‌گرداند (برخلاف localStorage).
import { useCallback, useEffect, useMemo, useState, createContext, useContext, type ReactNode } from "react";
import {
  useGetVisit,
  getGetVisitQueryKey,
  useGetActiveOrganization,
  type Product,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { parseRial } from "@/lib/currency";
import { calcOrderTotalsWithVat } from "@/lib/vat";
import { linkedVisitId } from "@/lib/visit-order";
import type { OrderInput } from "@workspace/api-client-react";

export interface CartItem {
  productId: number;
  productName: string;
  qty: number;
  price: number;
  image: string;
  stock?: number;
  isBonus?: boolean;
}

export type PaymentMethod = NonNullable<OrderInput["paymentMethod"]>;

export interface OrderDraft {
  cart: CartItem[];
  customerId: number | null;
  discount: string;
  paymentMethod: PaymentMethod;
  notes: string;
  visitId: number | null;
}

export interface SubmitError {
  message: string;
  productId?: number;
}

export const DRAFT_STORAGE_KEY = "forooshyar:order-draft:v1";
const DRAFT_VERSION = 1;

const EMPTY_DRAFT: OrderDraft = {
  cart: [],
  customerId: null,
  discount: "0",
  paymentMethod: "CASH",
  notes: "",
  visitId: null,
};

function n(v: number) {
  return v.toLocaleString("fa-IR");
}

function isValidCartItem(c: unknown): c is CartItem {
  if (!c || typeof c !== "object") return false;
  const item = c as Record<string, unknown>;
  return (
    typeof item.productId === "number" &&
    Number.isSafeInteger(item.productId) &&
    item.productId > 0 &&
    typeof item.productName === "string" &&
    typeof item.qty === "number" &&
    Number.isSafeInteger(item.qty) &&
    item.qty > 0 &&
    typeof item.price === "number" &&
    Number.isFinite(item.price) &&
    item.price >= 0
  );
}

/** خواندن draft از sessionStorage؛ خراب یا نسخه قدیمی = draft خالی. */
export function loadDraft(): OrderDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed?.version !== DRAFT_VERSION || !Array.isArray(parsed.cart)) return null;
    const cart = (parsed.cart as unknown[]).filter(isValidCartItem);
    return {
      cart,
      customerId:
        typeof parsed.customerId === "number" && Number.isSafeInteger(parsed.customerId)
          ? parsed.customerId
          : null,
      discount: typeof parsed.discount === "string" ? parsed.discount : "0",
      paymentMethod:
        parsed.paymentMethod === "CASH" ||
        parsed.paymentMethod === "CARD" ||
        parsed.paymentMethod === "CREDIT" ||
        parsed.paymentMethod === "CHEQUE"
          ? parsed.paymentMethod
          : "CASH",
      notes: typeof parsed.notes === "string" ? parsed.notes : "",
      visitId:
        typeof parsed.visitId === "number" && Number.isSafeInteger(parsed.visitId)
          ? parsed.visitId
          : null,
    };
  } catch {
    return null;
  }
}

function saveDraft(draft: OrderDraft) {
  try {
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ version: DRAFT_VERSION, ...draft }));
  } catch {
    // ذخیره‌سازی در دسترس نیست (حالت خصوصی و...) — جریان بدون ماندگاری ادامه می‌یابد.
  }
}

/** پاک‌کردن draft ذخیره‌شده؛ پس از ثبت موفق یا خروج فراخوانی می‌شود. */
export function clearOrderDraft() {
  try {
    sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // نادیده بگیر
  }
}

/**
 * رویداد خروج: auth-context هنگام logout آن را شلیک می‌کند تا provider
 * (که به AuthProvider دسترسی ندارد) draft درون‌حافظه‌ای را هم خالی کند.
 */
export const ORDER_DRAFT_CLEAR_EVENT = "forooshyar:clear-order-draft";

interface OrderDraftContextValue extends OrderDraft {
  addToCart: (product: Product) => void;
  updateQty: (productId: number, delta: number) => void;
  removeFromCart: (productId: number) => void;
  clearCart: () => void;
  setBonus: (productId: number, isBonus: boolean) => void;
  setCustomerId: (id: number | null) => void;
  setDiscount: (value: string) => void;
  setPaymentMethod: (method: PaymentMethod) => void;
  setNotes: (value: string) => void;
  setVisitId: (id: number | null) => void;
  clearDraft: () => void;
  submitError: SubmitError | null;
  setSubmitError: (error: SubmitError | null) => void;
}

const OrderDraftContext = createContext<OrderDraftContextValue | null>(null);

export function OrderDraftProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<OrderDraft>(() => loadDraft() ?? EMPTY_DRAFT);
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);

  useEffect(() => {
    saveDraft(draft);
  }, [draft]);

  // خروج: draft درون‌حافظه‌ای را هم خالی کن تا ورود بعدی با سبد کهنه شروع نشود.
  useEffect(() => {
    const onClear = () => {
      clearOrderDraft();
      setDraft(EMPTY_DRAFT);
      setSubmitError(null);
    };
    window.addEventListener(ORDER_DRAFT_CLEAR_EVENT, onClear);
    return () => window.removeEventListener(ORDER_DRAFT_CLEAR_EVENT, onClear);
  }, []);

  const addToCart = useCallback(
    (p: Product) => {
      const stock = p.stock ?? 0;
      if (stock <= 0) {
        toast({ title: "محصول ناموجود است", variant: "destructive" });
        return;
      }
      setDraft((prev) => {
        const ex = prev.cart.find((c) => c.productId === p.id);
        if (ex) {
          if (ex.qty >= stock) {
            toast({
              title: "سقف موجودی",
              description: `حداکثر موجودی قابل سفارش ${n(stock)} عدد می‌باشد.`,
              variant: "destructive",
            });
            return prev;
          }
          return {
            ...prev,
            cart: prev.cart.map((c) =>
              c.productId === p.id ? { ...c, qty: c.qty + 1 } : c
            ),
          };
        }
        return {
          ...prev,
          cart: [
            ...prev.cart,
            {
              productId: p.id,
              productName: p.name,
              qty: 1,
              price: p.price,
              image: p.image ?? "📦",
              stock,
            },
          ],
        };
      });
    },
    [toast]
  );

  const updateQty = useCallback(
    (productId: number, delta: number) => {
      setDraft((prev) => ({
        ...prev,
        cart: prev.cart.flatMap((c) => {
          if (c.productId !== productId) return [c];
          const newQty = c.qty + delta;
          if (delta > 0 && c.stock !== undefined && newQty > c.stock) {
            toast({
              title: "سقف موجودی",
              description: `بیشتر از ${n(c.stock)} عدد در انبار موجود نیست.`,
              variant: "destructive",
            });
            return [c];
          }
          return newQty <= 0 ? [] : [{ ...c, qty: newQty }];
        }),
      }));
    },
    [toast]
  );

  const removeFromCart = useCallback((productId: number) => {
    setDraft((prev) => ({ ...prev, cart: prev.cart.filter((c) => c.productId !== productId) }));
  }, []);

  const clearCart = useCallback(() => {
    setDraft((prev) => ({ ...prev, cart: [] }));
  }, []);

  const setBonus = useCallback((productId: number, isBonus: boolean) => {
    setDraft((prev) => ({
      ...prev,
      cart: prev.cart.map((c) => (c.productId === productId ? { ...c, isBonus } : c)),
    }));
  }, []);

  const setCustomerId = useCallback((id: number | null) => {
    setDraft((prev) => ({ ...prev, customerId: id }));
  }, []);

  const setDiscount = useCallback((value: string) => {
    setDraft((prev) => ({ ...prev, discount: value }));
  }, []);

  const setPaymentMethod = useCallback((method: PaymentMethod) => {
    setDraft((prev) => ({ ...prev, paymentMethod: method }));
  }, []);

  const setNotes = useCallback((value: string) => {
    setDraft((prev) => ({ ...prev, notes: value }));
  }, []);

  const setVisitId = useCallback((id: number | null) => {
    setDraft((prev) => (prev.visitId === id ? prev : { ...prev, visitId: id }));
  }, []);

  const clearDraft = useCallback(() => {
    clearOrderDraft();
    setDraft(EMPTY_DRAFT);
    setSubmitError(null);
  }, []);

  const value = useMemo<OrderDraftContextValue>(
    () => ({
      ...draft,
      addToCart,
      updateQty,
      removeFromCart,
      clearCart,
      setBonus,
      setCustomerId,
      setDiscount,
      setPaymentMethod,
      setNotes,
      setVisitId,
      clearDraft,
      submitError,
      setSubmitError,
    }),
    [
      draft,
      addToCart,
      updateQty,
      removeFromCart,
      clearCart,
      setBonus,
      setCustomerId,
      setDiscount,
      setPaymentMethod,
      setNotes,
      setVisitId,
      clearDraft,
      submitError,
    ]
  );

  return <OrderDraftContext.Provider value={value}>{children}</OrderDraftContext.Provider>;
}

export function useOrderDraft(): OrderDraftContextValue {
  const ctx = useContext(OrderDraftContext);
  if (!ctx) throw new Error("useOrderDraft باید داخل OrderDraftProvider استفاده شود");
  return ctx;
}

/**
 * ویزیتِ قفل‌شده جریان سفارش: visitId از draft می‌آید (قدم کاتالوگ آن را
 * از ?visitId= در URL می‌خواند و در draft می‌گذارد). وقتی ویزیت بارگذاری شد
 * و با visitId مطابقت داشت، مشتری به مشتری همان ویزیت قفل می‌شود.
 */
export function useOrderVisit() {
  const { visitId, customerId, setCustomerId } = useOrderDraft();
  const visit = useGetVisit(visitId ?? 0, {
    query: { queryKey: getGetVisitQueryKey(visitId ?? 0), enabled: visitId !== null },
  });
  const visitRequested = visitId !== null;
  const connectedVisit = linkedVisitId(visitId, visit.data, customerId);

  useEffect(() => {
    if (visit.data && visit.data.id === visitId) setCustomerId(visit.data.customerId);
  }, [visit.data, visitId, setCustomerId]);

  return { visitId, visit, visitRequested, connectedVisit };
}

/** جمع‌های سفارش از سبد و تخفیف draft + نرخ مالیات سازمان فعال. */
export function useOrderTotals() {
  const { cart, discount } = useOrderDraft();
  const { data: activeOrg } = useGetActiveOrganization();
  const orgVatRate = typeof activeOrg?.vatRate === "number" ? activeOrg.vatRate : 0;

  const subtotal = cart.reduce((s, c) => s + (c.isBonus ? 0 : c.price * c.qty), 0);
  const discountAmount = parseRial(discount);
  const invalidDiscount = discountAmount === null || discountAmount > subtotal;
  const { vatAmount, total } = calcOrderTotalsWithVat(subtotal, discountAmount ?? 0, orgVatRate);
  const totalItemsCount = cart.reduce((s, c) => s + c.qty, 0);

  return { subtotal, discountAmount, invalidDiscount, vatAmount, total, totalItemsCount, orgVatRate };
}

/** پیام «موجودی کافی نیست (محصول #id)» سرور را به شناسه محصول برمی‌گرداند. */
export function parseStockErrorProductId(message: string): number | null {
  const m = message.match(/محصول #(\d+)/);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
