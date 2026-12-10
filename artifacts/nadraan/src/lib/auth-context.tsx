import { createContext, useContext, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getUser, getToken, clearAuth, type AuthUser } from "./auth";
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
  const [user, setUser] = useState<AuthUser | null>(getUser);
  const [token, setToken] = useState<string | null>(getToken);

  function setAuthWithToken(u: AuthUser, t: string) {
    setUser(u);
    setToken(t);
  }

  function logout() {
    clearAuth();
    clearOrderDraft();
    window.dispatchEvent(new Event(ORDER_DRAFT_CLEAR_EVENT));
    setUser(null);
    setToken(null);
    queryClient.clear();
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
