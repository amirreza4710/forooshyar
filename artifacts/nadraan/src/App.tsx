import { CollectionsPage, DeliveriesPage, CommissionsPage, AlertsPage } from "@/pages/operations";
import { useEffect } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/query-client";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { canAccessRoute } from "@/lib/permissions";

import LoginPage from "@/pages/login";
import HydraPage from "@/pages/hydra";
import ReportsPage from "@/pages/reports";
import DashboardPage from "@/pages/dashboard";
import TargetsPage from "@/pages/targets";
import NewOrderPage from "@/pages/new-order";
import CartStepPage from "@/pages/new-order/steps/CartStep";
import CustomerStepPage from "@/pages/new-order/steps/CustomerStep";
import ReviewStepPage from "@/pages/new-order/steps/ReviewStep";
import { OrderDraftProvider } from "@/pages/new-order/OrderDraftContext";
import OrdersPage from "@/pages/orders";
import VisitsPage from "@/pages/visits";
import ProductsPage from "@/pages/products";
import CustomersPage from "@/pages/customers";
import UsersPage from "@/pages/users";
import ProfilePage from "@/pages/profile";
import BrandingPage from "@/pages/branding";
import InvoicePage from "@/pages/invoice";
import DevAdminOverviewPage from "@/pages/dev-admin/overview";
import DevAdminErrorsPage from "@/pages/dev-admin/errors";
import DevAdminLayout from "@/pages/dev-admin/layout";
import AppLayout from "@/components/layout/AppLayout";
import NotFound from "@/pages/not-found";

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
    if (!token) {
      navigate("/login");
    } else if (path && user && !canAccessRoute(user.role, path)) {
      navigate(canAccessRoute(user.role, "/") ? "/" : "/profile");
    }
  }, [token, user, path, navigate]);

  if (!token) return null;
  if (path && user && !canAccessRoute(user.role, path)) return null;

  return (
    <AppLayout>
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
    if (!token) {
      navigate("/login");
    } else if (path && user && !canAccessRoute(user.role, path)) {
      navigate(canAccessRoute(user.role, "/") ? "/" : "/profile");
    }
  }, [token, user, path, navigate]);

  if (!token) return null;
  if (path && user && !canAccessRoute(user.role, path)) return null;

  return <Component />;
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
    <Switch>
      <Route path="/login" component={LoginPage} />
      <Route
        path="/"
        component={() => <ProtectedRoute component={DashboardPage} path="/" />}
      />
      <Route
        path="/dashboard"
        component={() => <ProtectedRoute component={DashboardPage} path="/dashboard" />}
      />
      <Route
        path="/new-order"
        component={() => <ProtectedRoute component={NewOrderPage} path="/new-order" />}
      />
      <Route
        path="/new-order/cart"
        component={() => <ProtectedRoute component={CartStepPage} path="/new-order" />}
      />
      <Route
        path="/new-order/customer"
        component={() => <ProtectedRoute component={CustomerStepPage} path="/new-order" />}
      />
      <Route
        path="/new-order/review"
        component={() => <ProtectedRoute component={ReviewStepPage} path="/new-order" />}
      />
      <Route
        path="/orders"
        component={() => <ProtectedRoute component={OrdersPage} path="/orders" />}
      />
      <Route
        path="/orders/:id/invoice"
        component={() => <ProtectedPrintRoute component={InvoicePage} path="/orders" />}
      />
      <Route
        path="/branding"
        component={() => <ProtectedRoute component={BrandingPage} path="/branding" />}
      />
      <Route path="/collections" component={() => <ProtectedRoute component={CollectionsPage} path="/collections" />} />
      <Route path="/deliveries" component={() => <ProtectedRoute component={DeliveriesPage} path="/deliveries" />} />
      <Route path="/commissions" component={() => <ProtectedRoute component={CommissionsPage} path="/commissions" />} />
      <Route path="/alerts" component={() => <ProtectedRoute component={AlertsPage} path="/alerts" />} />
      <Route path="/hydra" component={() => <ProtectedRoute component={HydraPage} path="/hydra" />} />
      <Route path="/reports" component={() => <ProtectedRoute component={ReportsPage} path="/reports" />} />
      <Route path="/targets" component={() => <ProtectedRoute component={TargetsPage} path="/targets" />} />
      <Route path="/visits" component={() => <ProtectedRoute component={VisitsPage} path="/visits" />} />
      <Route
        path="/products"
        component={() => <ProtectedRoute component={ProductsPage} path="/products" />}
      />
      <Route
        path="/customers"
        component={() => <ProtectedRoute component={CustomersPage} path="/customers" />}
      />
      <Route
        path="/users"
        component={() => <ProtectedRoute component={UsersPage} path="/users" />}
      />
      <Route
        path="/profile"
        component={() => <ProtectedRoute component={ProfilePage} path="/profile" />}
      />
      <Route
        path="/dev-admin"
        component={() => <ProtectedDevAdminRoute component={DevAdminOverviewPage} path="/dev-admin" />}
      />
      <Route
        path="/dev-admin/errors"
        component={() => <ProtectedDevAdminRoute component={DevAdminErrorsPage} path="/dev-admin" />}
      />
      <Route component={NotFound} />
    </Switch>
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
