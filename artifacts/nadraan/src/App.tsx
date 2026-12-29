import { Suspense, lazy, useEffect } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/query-client";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { authScope } from "@/lib/auth";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { canAccessRoute } from "@/lib/permissions";

import LoginPage from "@/pages/login";
import { OrderDraftProvider } from "@/pages/new-order/OrderDraftContext";
import AppLayout from "@/components/layout/AppLayout";
import NotFound from "@/pages/not-found";

const DashboardPage = lazy(() => import("@/pages/dashboard"));
const ReportsPage = lazy(() => import("@/pages/reports"));
const UsersPage = lazy(() => import("@/pages/users"));
const OrdersPage = lazy(() => import("@/pages/orders"));
const CustomersPage = lazy(() => import("@/pages/customers"));
const ProductsPage = lazy(() => import("@/pages/products"));
const NewOrderPage = lazy(() => import("@/pages/new-order"));
const CartStepPage = lazy(() => import("@/pages/new-order/steps/CartStep"));
const CustomerStepPage = lazy(() => import("@/pages/new-order/steps/CustomerStep"));
const ReviewStepPage = lazy(() => import("@/pages/new-order/steps/ReviewStep"));
const VisitsPage = lazy(() => import("@/pages/visits"));
const TargetsPage = lazy(() => import("@/pages/targets"));
const HydraPage = lazy(() => import("@/pages/hydra"));
const ProfilePage = lazy(() => import("@/pages/profile"));
const BrandingPage = lazy(() => import("@/pages/branding"));
const InvoicePage = lazy(() => import("@/pages/invoice"));
const DevAdminOverviewPage = lazy(() => import("@/pages/dev-admin/overview"));
const DevAdminErrorsPage = lazy(() => import("@/pages/dev-admin/errors"));
const DevAdminLayout = lazy(() => import("@/pages/dev-admin/layout"));
const CollectionsPage = lazy(() =>
  import("@/pages/operations").then((m) => ({ default: m.CollectionsPage })),
);
const DeliveriesPage = lazy(() =>
  import("@/pages/operations").then((m) => ({ default: m.DeliveriesPage })),
);
const CommissionsPage = lazy(() =>
  import("@/pages/operations").then((m) => ({ default: m.CommissionsPage })),
);
const AlertsPage = lazy(() =>
  import("@/pages/operations").then((m) => ({ default: m.AlertsPage })),
);

function ProtectedRoute({
  component: Component,
  path,
}: {
  component: React.ComponentType;
  path?: string;
}) {
  const { token, user } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!token || !user) {
      navigate("/login");
    } else if (!user.organization && path !== "/profile") {
      navigate("/profile");
    } else if (path && !canAccessRoute(user.role, path)) {
      navigate(canAccessRoute(user.role, "/") ? "/" : "/profile");
    }
  }, [token, user, path, navigate]);

  if (!token || !user) return null;
  if (!user.organization && path !== "/profile") return null;
  if (path && user && !canAccessRoute(user.role, path)) return null;

  if (!user.organization) return <Component key={authScope(user)} />;
  return (
    <AppLayout key={authScope(user)}>
      <Component />
    </AppLayout>
  );
}

/**
 * مسیر چاپ فاکتور: بدون نوار کناری (قالب چاپ تمیز) ولی همچنان پشت احراز هویت
 * و همان سطح دسترسی مسیر /orders. (PR-2)
 */
function ProtectedPrintRoute({
  component: Component,
  path,
}: {
  component: React.ComponentType;
  path?: string;
}) {
  const { token, user } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!token || !user) {
      navigate("/login");
    } else if (!user.organization && path !== "/profile") {
      navigate("/profile");
    } else if (path && !canAccessRoute(user.role, path)) {
      navigate(canAccessRoute(user.role, "/") ? "/" : "/profile");
    }
  }, [token, user, path, navigate]);

  if (!token || !user) return null;
  if (!user.organization && path !== "/profile") return null;
  if (path && user && !canAccessRoute(user.role, path)) return null;

  return <Component key={authScope(user)} />;
}

/**
 * روت‌های پنل دولوپر: همان گیت ProtectedRoute (بی‌توکن → /login؛
 * canAccessRoute سطح ≤ ۲) ولی با لی‌اوت مینیمال خود پنل، نه شل اپ
 * (بدون Sidebar/MobileBottomNav/هدر اپ) — دستور ۲۰۲۶-۱۲-۱۰ «پنل از شل جدا بشه».
 */
function ProtectedDevAdminRoute({
  component: Component,
  path,
}: {
  component: React.ComponentType;
  path?: string;
}) {
  const { token, user } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!token) {
      navigate("/login");
    } else if (path && user && !canAccessRoute(user.role, path)) {
      navigate(canAccessRoute(user.role, "/") ? "/" : "/profile");
    }
  }, [token, user, path, navigate]);

  if (!token) return null;
  if (path && user && !canAccessRoute(user.role, path)) return null;

  return (
    <DevAdminLayout>
      <Component />
    </DevAdminLayout>
  );
}

function Router() {
  return (
    <Suspense fallback={<div role="status" className="p-6 text-sm text-muted-foreground">در حال بارگذاری...</div>}>
      <Switch>
        <Route path="/login" component={LoginPage} />
        <Route path="/">
          {() => <ProtectedRoute component={DashboardPage} path="/" />}
        </Route>
        <Route path="/dashboard">
          {() => <ProtectedRoute component={DashboardPage} path="/dashboard" />}
        </Route>
        <Route path="/new-order">
          {() => <ProtectedRoute component={NewOrderPage} path="/new-order" />}
        </Route>
        <Route path="/new-order/cart">
          {() => <ProtectedRoute component={CartStepPage} path="/new-order" />}
        </Route>
        <Route path="/new-order/customer">
          {() => <ProtectedRoute component={CustomerStepPage} path="/new-order" />}
        </Route>
        <Route path="/new-order/review">
          {() => <ProtectedRoute component={ReviewStepPage} path="/new-order" />}
        </Route>
        <Route path="/orders">
          {() => <ProtectedRoute component={OrdersPage} path="/orders" />}
        </Route>
        <Route path="/orders/:id/invoice">
          {() => <ProtectedPrintRoute component={InvoicePage} path="/orders" />}
        </Route>
        <Route path="/branding">
          {() => <ProtectedRoute component={BrandingPage} path="/branding" />}
        </Route>
        <Route path="/collections">
          {() => <ProtectedRoute component={CollectionsPage} path="/collections" />}
        </Route>
        <Route path="/deliveries">
          {() => <ProtectedRoute component={DeliveriesPage} path="/deliveries" />}
        </Route>
        <Route path="/commissions">
          {() => <ProtectedRoute component={CommissionsPage} path="/commissions" />}
        </Route>
        <Route path="/alerts">
          {() => <ProtectedRoute component={AlertsPage} path="/alerts" />}
        </Route>
        <Route path="/hydra">
          {() => <ProtectedRoute component={HydraPage} path="/hydra" />}
        </Route>
        <Route path="/reports">
          {() => <ProtectedRoute component={ReportsPage} path="/reports" />}
        </Route>
        <Route path="/targets">
          {() => <ProtectedRoute component={TargetsPage} path="/targets" />}
        </Route>
        <Route path="/visits">
          {() => <ProtectedRoute component={VisitsPage} path="/visits" />}
        </Route>
        <Route path="/products">
          {() => <ProtectedRoute component={ProductsPage} path="/products" />}
        </Route>
        <Route path="/customers">
          {() => <ProtectedRoute component={CustomersPage} path="/customers" />}
        </Route>
        <Route path="/users">
          {() => <ProtectedRoute component={UsersPage} path="/users" />}
        </Route>
        <Route path="/profile">
          {() => <ProtectedRoute component={ProfilePage} path="/profile" />}
        </Route>
        <Route path="/dev-admin">
          {() => <ProtectedDevAdminRoute component={DevAdminOverviewPage} path="/dev-admin" />}
        </Route>
        <Route path="/dev-admin/errors">
          {() => <ProtectedDevAdminRoute component={DevAdminErrorsPage} path="/dev-admin" />}
        </Route>
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <OrderDraftProvider>
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
              <Router />
            </WouterRouter>
            <Toaster />
          </OrderDraftProvider>
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
