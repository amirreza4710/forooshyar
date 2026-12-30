import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AUTH_CHANGED_EVENT, authScope, isAuthStorageEvent, readAuthSession, clearAuth, type AuthUser } from "./auth";
import { useToast } from "@/hooks/use-toast";
import { clearOrderDraft, ORDER_DRAFT_CLEAR_EVENT } from "@/pages/new-order/OrderDraftContext";

export interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
  setAuth: (user: AuthUser, token: string) => void;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  setAuth: () => {},
  logout: () => {},
});

/**
 * Hook to access current auth state (user, token) and auth actions (login, logout)
 * Can be used from any component without causing import cycles
 */
export function useAuth() {
  return useContext(AuthContext);
}

/**
 * Provider component that manages auth state.
 * Must be rendered inside QueryClientProvider (uses useQueryClient for logout cleanup).
 * Typically wraps the entire app in App.tsx
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [{ user, token }, setSession] = useState(readAuthSession);

  const scopeRef = useRef(authScope(user));
  const { dismiss } = useToast();
  function replaceSession(u: AuthUser | null, t: string | null) {
    const scope = authScope(u);
    if (scope !== scopeRef.current) {
      scopeRef.current = scope;
      void queryClient.cancelQueries();
      queryClient.clear();
      clearOrderDraft();
      window.dispatchEvent(new Event(ORDER_DRAFT_CLEAR_EVENT));
      dismiss();
    }
    setSession({ user: u, token: t });
  }

  function setAuthWithToken(u: AuthUser, t: string) {
    replaceSession(u, t);
  }

  useEffect(() => {
    const sync = () => {
      const current = readAuthSession();
      replaceSession(current.user, current.token);
    };
    const syncFromStorage = (event: StorageEvent) => {
      if (isAuthStorageEvent(event)) sync();
    };
    window.addEventListener(AUTH_CHANGED_EVENT, sync);
    window.addEventListener("storage", syncFromStorage);
    // Reconcile any normal tab change occurring before the listeners were mounted.
    sync();
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, sync);
      window.removeEventListener("storage", syncFromStorage);
    };
  }, [queryClient]);

  function logout() {
    clearAuth();
    replaceSession(null, null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        setAuth: setAuthWithToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
