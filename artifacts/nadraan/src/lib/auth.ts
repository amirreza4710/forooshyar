const TOKEN_KEY =
  import.meta.env.VITE_DEMO_MODE === "true"
    ? "forooshyar_demo_token"
    : "nadraan_token";
const USER_KEY =
  import.meta.env.VITE_DEMO_MODE === "true"
    ? "forooshyar_demo_user"
    : "nadraan_user";

export interface AuthUser {
  id: number;
  username: string;
  name: string;
  role: string;
  /** سازمان فعال کاربر (PR-1 multi-tenancy) — در login و switch-org پر می‌شود. */
  organization?: { id: number; name: string } | null;
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveAuth(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function isAuthenticated(): boolean {
  return !!getToken();
}
