const TOKEN_KEY =
  import.meta.env.VITE_DEMO_MODE === "true"
    ? "forooshyar_demo_token"
    : "nadraan_token";
const USER_KEY =
  import.meta.env.VITE_DEMO_MODE === "true"
    ? "forooshyar_demo_user"
    : "nadraan_user";
const REFRESH_TOKEN_KEY =
  import.meta.env.VITE_DEMO_MODE === "true"
    ? "forooshyar_demo_refresh_token"
    : "nadraan_refresh_token";

export interface AuthUser {
  id: number;
  username: string;
  name: string;
  role: string;
  /** سازمان فعال کاربر (PR-1 multi-tenancy) — در login و switch-org پر می‌شود. */
  organization?: { id: number; name: string; logoUrl?: string | null } | null;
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

export function saveAuth(token: string, user: AuthUser, refreshToken?: string | null): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  // refreshToken: undefined = دست‌نخورده بماند؛ null = توکن قبلی پاک شود (مثلاً logout).
  if (refreshToken === null) {
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  } else if (refreshToken !== undefined) {
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
}

/** Refresh token دریافتی در login؛ در حالت نمایشی صادر نمی‌شود (null). */
export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export const AUTH_CHANGED_EVENT = "forooshyar:auth-changed";

export function authScope(user: AuthUser | null): string {
  return user ? `${user.id}:${user.organization?.id ?? "personal"}` : "signed-out";
}

/** Only auth keys in this build's localStorage affect the shared session. */
export function isAuthStorageEvent(event: StorageEvent): boolean {
  return event.storageArea === localStorage && (
    event.key === null || event.key === TOKEN_KEY || event.key === USER_KEY || event.key === REFRESH_TOKEN_KEY
  );
}

export function readAuthSession(): { user: AuthUser | null; token: string | null } {
  const token = getToken();
  const user = getUser();
  return token && user ? { user, token } : { user: null, token: null };
}

export function notifyAuthChanged(): void {
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

/** Keep the personal identity; an ended organization session has no tenant UI. */
export function clearActiveOrganization(): void {
  const token = getToken();
  const user = getUser();
  if (!token || !user?.organization) return;
  saveAuth(token, { ...user, organization: null }, null);
  notifyAuthChanged();
}

export function isAuthenticated(): boolean {
  return !!getToken();
}
