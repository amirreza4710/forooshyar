import { useEffect, useRef, useState } from "react";
import { ApiError, submitOfflineVisit } from "@workspace/api-client-react";
import { useAuth } from "@/lib/auth-context";
import { getToken, getUser } from "@/lib/auth";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { canDiscard, canStartOnline, changeVisitDraft, confirmedReceipt, definiteRejection, loadVisitDraft, newDraft, sameScope, validScope,
  type DraftScope, type VisitDraft } from "@/lib/offline-visit-draft";

function scopeOf(user: { id: number; organization?: { id: number } | null } | null): DraftScope | null {
  const s = user?.organization ? { userId: user.id, organizationId: user.organization.id } : null;
  return validScope(s) ? s : null;
}
export function useOfflineVisitDraft(refreshVisits: () => void) {
  const { user, token } = useAuth();
  const demo = import.meta.env.VITE_DEMO_MODE === "true";
  const scope = demo || !token ? null : scopeOf(user);
  const uid = scope?.userId, oid = scope?.organizationId;
  const online = useNetworkStatus();
  const [draft, setDraft] = useState<VisitDraft | null>(null);
  const [ready, setReady] = useState(false);
  const [loadedScope, setLoadedScope] = useState<DraftScope | null>(null);
  const [storageEpoch, setStorageEpoch] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const epoch = useRef(0);
  const active = useRef(false);
  const inFlight = useRef(false);
  function current(s: DraftScope, id: number) {
    try { return active.current && epoch.current === id && !!getToken() && sameScope(s, scopeOf(getUser())); }
    catch { return false; }
  }
  useEffect(() => {
    const id = ++epoch.current;
    active.current = true; inFlight.current = false;
    setDraft(null); setReady(false); setLoadedScope(null); setBusy(false); setError("");
    const s = uid && oid ? { userId: uid, organizationId: oid } : null;
    if (s) void loadVisitDraft(s).then(d => {
      if (current(s, id)) { setDraft(d); setLoadedScope(s); setReady(true); }
    }).catch(() => {
      if (current(s, id)) setError("پیش‌نویس محلی قابل خواندن نیست؛ ارسال غیرفعال است.");
    });
    return () => { active.current = false; epoch.current++; };
  }, [uid, oid, storageEpoch]);
  useEffect(() => {
    const s = uid && oid ? { userId: uid, organizationId: oid } : null;
    let prior = false;
    const observe = () => {
      let matched = false;
      try { matched = !!getToken() && sameScope(s, scopeOf(getUser())); } catch { /* unavailable */ }
      if (matched !== prior) {
        prior = matched; epoch.current++; active.current=false;
        setDraft(null);setReady(false);setLoadedScope(null);setStorageEpoch(n=>n+1);
      }
    };
    try { prior = !!getToken() && sameScope(s, scopeOf(getUser())); } catch { /* unavailable */ }
    window.addEventListener("storage",observe);
    return () => window.removeEventListener("storage",observe);
  }, [uid, oid]);
  const usable = !!scope && ready && sameScope(scope,loadedScope) && current(scope, epoch.current);
  const visible = usable && sameScope(draft, scope) ? draft : null;
  async function apply(operation: (s: DraftScope, id: number) => Promise<void>) {
    const s = scope, id = epoch.current;
    if (!s || !usable || inFlight.current || !current(s,id)) return;
    inFlight.current = true; setBusy(true); setError("");
    try { await operation(s,id); }
    catch {
      if (current(s,id)) {
        setError("پیش‌نویس قابل تغییر نبود؛ وضعیت ذخیره‌شده دوباره بررسی می‌شود.");
        try { const latest = await loadVisitDraft(s); if (current(s,id)) setDraft(latest); }
        catch { if (current(s,id)) setReady(false); }
      }
    } finally { if (current(s,id)) { inFlight.current=false; setBusy(false); } }
  }
  async function save(customerId: number): Promise<boolean> {
    let saved = false;
    await apply(async (s,id) => {
      const d = newDraft(s,customerId,crypto.randomUUID(),new Date().toISOString());
      const stored = await changeVisitDraft(s,null,{kind:"save",draft:d});
      if (current(s,id)) { setDraft(stored); saved=true; }
    });
    return saved;
  }
  async function send() {
    if (!visible || visible.state === "sent" || !online || !navigator.onLine) return;
    const starting = visible;
    await apply(async (s,id) => {
      const staged = await changeVisitDraft(s,starting,{kind:"send"});
      if (!staged || !current(s,id)) return;
      setDraft(staged);
      // No React Query paused mutation or automatic resend on online events.
      // Server checks expected scope even if the normal auth client refreshes.
      let state: "uncertain" | "failed" = "uncertain";
      try {
        if (!current(s,id)) return;
        if (!navigator.onLine) throw new Error("Connection changed");
        const value = await submitOfflineVisit({ clientActionId: staged.clientActionId,
          customerId: staged.customerId, expectedUserId: s.userId, expectedOrganizationId: s.organizationId });
        const receipt = confirmedReceipt(staged,value);
        if (receipt) {
          if (!current(s,id)) return;
          const committed = await changeVisitDraft(s,staged,{kind:"sent",receipt});
          if (current(s,id)) { setDraft(committed); refreshVisits(); }
          return;
        }
      } catch (err) {
        // Only a first, definite rejection may be labelled failed; after an
        // earlier ambiguous attempt, even a rejection cannot disprove a commit.
        if (err instanceof ApiError && definiteRejection(starting,err.status,err.data)) state="failed";
      }
      if (!current(s,id)) return;
      const pending = await changeVisitDraft(s,staged,{kind:state});
      if (current(s,id)) {
        setDraft(pending);
        setError(state==="failed" ? "سرور این اقدام را قطعاً نپذیرفت؛ می‌توانید پیش‌نویس را صریحاً حذف کنید." : "تأیید سرور دریافت نشد؛ وضعیت نامشخص است. فقط همان اقدام را دوباره ارسال کنید.");
      }
    });
  }
  async function remove() {
    if (!visible || !canDiscard(visible)) return;
    const starting = visible;
    await apply(async(s,id) => {
      await changeVisitDraft(s,starting,{kind:"remove"});
      if(current(s,id))setDraft(null);
    });
  }
  // The normal online start cannot outrun the persisted draft lookup. Re-read
  // on explicit submit so another tab's new draft is not silently ignored.
  async function authorizeOnlineStart(customerId: number, perform: () => void): Promise<boolean> {
    if (demo) {
      if (!canStartOnline(navigator.onLine,true,null,customerId)) return false;
      perform(); return true;
    }
    let authorized = false;
    await apply(async (s,id) => {
      const latest = await loadVisitDraft(s);
      if (!current(s,id)) return;
      setDraft(latest);
      if (!canStartOnline(navigator.onLine,true,latest,customerId)) {
        setError("برای همین مشتری پیش‌نویس تعیین‌تکلیف‌نشده وجود دارد یا اتصال برقرار نیست.");
        return;
      }
      authorized = true;
      perform();
    });
    return authorized;
  }
  const onlineReady = demo || usable;
  return { draft: visible, usable, online, onlineReady, busy, error, save, send, remove, authorizeOnlineStart };
}
