import type { RefreshResponse } from "@workspace/api-client-react";
import { authScope, getRefreshToken, getToken, getUser, notifyAuthChanged, saveAuth, type AuthUser } from "./auth";

/**
 * بازیابی توکن دسترسی (access token) با refresh token — برای اینکه نشست
 * بعد از ۱۵ دقیقه (انقضای JWT) نمیرد و سازمانِ انتخاب‌شده حفظ شود.
 *
 * چرا fetch خام به‌جای کلاینت تولیدشده؟ کلاینت تولیدشده روی customFetch
 * سوار است و customFetch خودش این هندلر را صدا می‌زند؛ صدا زدن refresh از
 * داخل همان لایه، چرخه می‌سازد. این تماس فقط لایهٔ انتقال را ترمیم می‌کند
 * و قراردادش همان تایپ تولیدشدهٔ RefreshResponse است.
 *
 * رفتار:
 * - اگر refresh token نداریم (مثلاً حالت نمایشی) بلافاصله null برمی‌گردد
 *   و هیچ درخواستی به شبکه نمی‌رود.
 * - هم‌زمان چند 401 فقط یک refresh می‌سازند (in-flight guard).
 * - توکن جدید + refresh token چرخش‌یافته ذخیره می‌شود؛ سازمانِ فعال از
 *   پاسخ refresh گرفته می‌شود (سازمانِ رکوردِ refresh) تا به‌صورت خاموش
 *   به قدیمی‌ترین سازمان برنگردد.
 * - هر خطایی (شبکه، 401، JSON خراب) یعنی نشست تمام شده: null برمی‌گردد
 *   و customFetch همان خطای 401 اصلی را پرتاب می‌کند تا کاربر دوباره
 *   وارد شود.
 */
let inFlightRefresh: Promise<string | null> | null = null;

export function refreshAccessToken(): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh;
  inFlightRefresh = doRefresh().finally(() => {
    inFlightRefresh = null;
  });
  return inFlightRefresh;
}

async function doRefresh(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  const oldToken = getToken();
  const storedUser = getUser();
  if (!refreshToken || !oldToken || !storedUser) return null;
  try {
    const res = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as RefreshResponse;
    if (!data?.token || data.user?.id !== storedUser.id) return null;
    if (getRefreshToken() !== refreshToken || getToken() !== oldToken ||
        authScope(getUser()) !== authScope(storedUser)) return null;
    const user: AuthUser = { ...data.user, organization: data.organization ?? null };
    saveAuth(data.token, user, data.refreshToken ?? null);
    notifyAuthChanged();
    // A changed scope is a new UI context, not permission to repeat the old action.
    return authScope(user) === authScope(storedUser) ? data.token : null;
  } catch {
    return null;
  }
}
