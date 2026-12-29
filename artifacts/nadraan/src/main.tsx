import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { setAuthTokenGetter, setTokenRefreshHandler, setOrgAccessEndedHandler } from "@workspace/api-client-react";
import { getToken, clearActiveOrganization } from "./lib/auth";
import { refreshAccessToken } from "./lib/auth-refresh";

document.documentElement.classList.add("dark");
document.documentElement.setAttribute("dir", "rtl");
document.documentElement.setAttribute("lang", "fa");

const saved = localStorage.getItem("nadraan_theme");
if (saved === "light") {
  document.documentElement.classList.remove("dark");
} else {
  document.documentElement.classList.add("dark");
}

setAuthTokenGetter(() => getToken());
setOrgAccessEndedHandler(clearActiveOrganization);

// بعد از 401 (انقضای JWT پس از ۱۵ دقیقه) یک‌بار توکن را تازه می‌کند تا نشست
// و سازمانِ انتخاب‌شده حفظ شود؛ اگر refresh ناموفق بود، همان 401 برمی‌گردد.
setTokenRefreshHandler(() => refreshAccessToken());

createRoot(document.getElementById("root")!).render(<App />);
