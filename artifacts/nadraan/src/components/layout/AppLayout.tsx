import { useState, useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "wouter";
import Sidebar from "./Sidebar";
import MobileBottomNav from "./MobileBottomNav";
import NotificationBell from "../NotificationBell";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Menu, Plus, ShoppingCart, UserCircle } from "lucide-react";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { useOrderDraft } from "@/pages/new-order/OrderDraftContext";
import { cartHref } from "@/pages/new-order/OrderStepper";

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 1024);
  useEffect(() => {
    const fn = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener("resize", fn);
    return () => window.removeEventListener("resize", fn);
  }, []);
  return isMobile;
}

const PAGE_TITLES: Record<string, string> = {
  "/hydra": "کنسول هیدرا",
  "/reports": "گزارش‌ها و تحلیل‌ها",
  "/":            "داشبورد",
  "/new-order":   "ثبت سفارش",
  "/new-order/cart": "سبد خرید",
  "/new-order/customer": "انتخاب مشتری",
  "/new-order/review": "تایید سفارش",
  "/orders":      "لیست سفارشات",
  "/products":    "کاتالوگ محصولات",
  "/customers":   "مشتریان",
  "/users":       "مدیریت و تنظیمات",
  "/visits": "ویزیت‌های میدانی",
  "/collections": "وصول مطالبات",
  "/deliveries": "توزیع و بارگیری",
  "/commissions": "پورسانت فروش",
  "/alerts": "هشدارهای عملیاتی",
  "/targets": "اهداف فروش",
  "/dashboard": "داشبورد",
  "/profile":     "پروفایل من",
};

export default function AppLayout({ children }: { children: ReactNode }) {
  const isMobile = useIsMobile();
  const online = useNetworkStatus();
  const menuButton = useRef<HTMLButtonElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(!isMobile);
  const [location, navigate] = useLocation();
  const { cart, visitId } = useOrderDraft();
  const totalItemsCount = cart.reduce((s, c) => s + c.qty, 0);

  useEffect(() => { setSidebarOpen(!isMobile); }, [isMobile]);

  // همبرگر موبایل با هر ناوبری (از جمله تغییر مرحله در جریان سفارش) بسته می‌شود؛
  // سایدبار ثابت دسکتاپ بسته نمی‌شود.
  useEffect(() => { if (isMobile) setSidebarOpen(false); }, [location, isMobile]);

  const closeOnNav = () => { if (isMobile) setSidebarOpen(false); };
  const pageTitle  = PAGE_TITLES[location] ?? "فروشیار پلاس";

  return (
    <div className="flex h-screen overflow-hidden bg-background" dir="rtl">

      {isMobile ? (
        <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
          <SheetContent side="right" dir="rtl" className="w-60 p-0" onCloseAutoFocus={event => { event.preventDefault(); menuButton.current?.focus(); }}>
            <SheetTitle className="sr-only">منوی اصلی</SheetTitle>
            <SheetDescription className="sr-only">انتخاب بخش‌های فروشیار پلاس</SheetDescription>
            <Sidebar onNavClick={closeOnNav} />
          </SheetContent>
        </Sheet>
      ) : sidebarOpen && <div className="shrink-0 h-screen w-60 relative"><Sidebar onNavClick={closeOnNav} /></div>}

      {/* Main content */}
      <main className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* Top bar */}
        <header className="shrink-0 z-10">
        <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 h-12 border-b border-border bg-background/95 backdrop-blur-sm">
          <button
            ref={menuButton}
            onClick={() => setSidebarOpen(o => !o)}
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors shrink-0 min-w-12 min-h-12 flex items-center justify-center"
            aria-label={sidebarOpen ? "بستن منوی اصلی" : "باز کردن منوی اصلی"}
            aria-expanded={sidebarOpen}
          >
            <Menu size={18} />
          </button>

          {/* Page title — visible on mobile */}
          <span className="text-sm font-semibold flex-1 truncate lg:hidden">{pageTitle}</span>

          {/* Date — visible on desktop */}
          <span className="text-xs text-muted-foreground truncate flex-1 hidden lg:block">
            {new Date().toLocaleDateString("fa-IR", {
              weekday: "long", year: "numeric", month: "long", day: "numeric",
            })}
          </span>

          {/* Quick actions: cart / new order / profile (icon-only) */}
          <button
            onClick={() => navigate(cartHref(visitId))}
            className="relative p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors shrink-0 min-w-12 min-h-12 flex items-center justify-center"
            aria-label="سبد خرید"
            title="سبد خرید"
          >
            <ShoppingCart size={18} />
            {totalItemsCount > 0 && (
              <span
                aria-hidden
                className="absolute top-0.5 left-0.5 min-w-5 h-5 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center shadow"
              >
                {totalItemsCount.toLocaleString("fa-IR")}
              </span>
            )}
          </button>
          <button
            onClick={() => navigate("/new-order")}
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors shrink-0 min-w-12 min-h-12 flex items-center justify-center"
            aria-label="ثبت سفارش جدید"
            title="ثبت سفارش جدید"
          >
            <Plus size={18} />
          </button>
          <button
            onClick={() => navigate("/profile")}
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors shrink-0 min-w-12 min-h-12 flex items-center justify-center"
            aria-label="پروفایل من"
            title="پروفایل من"
          >
            <UserCircle size={18} />
          </button>

          <NotificationBell />
        </div>
        {isMobile && <div role="status" aria-live="polite" aria-atomic="true" title="وضعیت اینترنت مرورگر؛ پاسخ‌گویی سرور جداگانه بررسی می‌شود" className={`flex items-center gap-2 border-b px-4 py-1.5 text-xs shrink-0 transition-colors motion-reduce:transition-none ${online ? "bg-emerald-500/5 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/10 text-amber-700 dark:text-amber-400"}`}>
          <span aria-hidden="true" className={`h-2 w-2 rounded-full shrink-0 ${online ? "bg-emerald-500" : "bg-amber-500 animate-pulse motion-reduce:animate-none"}`} />
          {online ? "آنلاین / متصل به سرور" : "آفلاین / اتصال به اینترنت برقرار نیست (حالت محلی)"}
        </div>}
        </header>

        {/* Page content */}
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {children}
        </div>
      </main>

      {/* Mobile bottom nav — only on mobile */}
      {isMobile && <MobileBottomNav />}
    </div>
  );
}
