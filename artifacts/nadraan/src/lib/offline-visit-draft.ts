import type { OfflineVisitStartAck } from "@workspace/api-client-react";

export type DraftScope = { userId: number; organizationId: number };
export type VisitDraft = DraftScope & {
  version: 1; revision: number; clientActionId: string; customerId: number;
  capturedAt: string; state: "pending" | "sending" | "uncertain" | "failed" | "sent";
  attempted: boolean; uncertainHistory: boolean; receipt?: { serverId: number; code: string; deleted: boolean; status: string };
};
const DB = "forooshyar-live-offline-visit-v1";
const STORE = "drafts";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const positiveId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= 2147483647;
export function validScope(s: DraftScope | null): s is DraftScope {
  return !!s && positiveId(s.userId) && positiveId(s.organizationId);
}
export function sameScope(a: DraftScope | null, b: DraftScope | null): boolean {
  return validScope(a) && validScope(b) && a.userId === b.userId && a.organizationId === b.organizationId;
}
function key(scope: DraftScope): string {
  if (!validScope(scope)) throw new Error("Invalid draft scope");
  return scope.organizationId + ":" + scope.userId;
}
export function newDraft(scope: DraftScope, customerId: number, actionId: string, capturedAt: string): VisitDraft {
  if (!validScope(scope) || !positiveId(customerId) || !UUID.test(actionId) || !validDate(capturedAt)) throw new Error("Invalid draft");
  return { userId: scope.userId, organizationId: scope.organizationId, version: 1, revision: 0,
    clientActionId: actionId, customerId, capturedAt, state: "pending", attempted: false, uncertainHistory: false };
}
function validDate(v: unknown): v is string {
  return typeof v === "string" && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
}
function validReceipt(v: unknown): v is NonNullable<VisitDraft["receipt"]> {
  if (!v || typeof v !== "object") return false;
  const r = v as NonNullable<VisitDraft["receipt"]>;
  return positiveId(r.serverId) && typeof r.code === "string" && /^VIS-[0-9]+$/.test(r.code) &&
    typeof r.deleted === "boolean" && ["IN_PROGRESS", "COMPLETED", "CANCELLED"].includes(r.status);
}
export function validateStoredDraft(value: unknown, scope: DraftScope): VisitDraft | null {
  if (value === undefined) return null;
  if (!value || typeof value !== "object") throw new Error("Unreadable draft");
  let d = value as VisitDraft;
  // R1 was never published, but older local previews may have an attempted
  // pending/failed record. Never infer a definite rejection from that format.
  if (!Object.prototype.hasOwnProperty.call(d,"uncertainHistory")) {
    d = { ...d, uncertainHistory: d.attempted && d.state !== "sent",
      state: d.attempted && d.state !== "sent" ? "uncertain" : d.state };
  }
  const allowed = ["userId","organizationId","version","revision","clientActionId","customerId","capturedAt","state","attempted","uncertainHistory","receipt"];
  if (Object.keys(d).some(k => !allowed.includes(k)) || !sameScope(d, scope) || d.version !== 1 ||
      !Number.isSafeInteger(d.revision) || d.revision < 0 || typeof d.clientActionId !== "string" ||
      !UUID.test(d.clientActionId) || !positiveId(d.customerId) || !validDate(d.capturedAt) ||
      !["pending","sending","uncertain","failed","sent"].includes(d.state) || typeof d.attempted !== "boolean" ||
      typeof d.uncertainHistory !== "boolean" ||
      (d.state === "pending" ? d.attempted || d.uncertainHistory : !d.attempted) ||
      (d.state === "failed" && d.uncertainHistory) || (d.state === "uncertain" && !d.uncertainHistory) ||
      (d.state === "sent" ? !validReceipt(d.receipt) || Object.keys(d.receipt).some(k=>!["serverId","code","deleted","status"].includes(k)) : d.receipt !== undefined)) throw new Error("Unreadable draft");
  return d;
}
export function confirmedReceipt(d: VisitDraft, value: unknown): NonNullable<VisitDraft["receipt"]> | null {
  if (!value || typeof value !== "object") return null;
  const a = value as OfflineVisitStartAck;
  if (a.clientActionId !== d.clientActionId || a.customerId !== d.customerId || a.userId !== d.userId ||
      a.organizationId !== d.organizationId || typeof a.replayed !== "boolean" || !validReceipt(a)) return null;
  return { serverId: a.serverId, code: a.code, deleted: a.deleted, status: a.status };
}
export type DraftChange = { kind: "save"; draft: VisitDraft } | { kind: "send" }
  | { kind: "uncertain" | "failed" } | { kind: "sent"; receipt: NonNullable<VisitDraft["receipt"]> }
  | { kind: "remove" };
export type ExpectedDraft = Pick<VisitDraft,"clientActionId"|"revision"> | null;
export function canDiscard(d: VisitDraft): boolean {
  return d.state === "sent" || (!d.attempted && d.state === "pending") ||
    (d.state === "failed" && !d.uncertainHistory);
}
/** Only the app's explicit pre-commit rejection of this ordinary request
 * qualifies. A generic 4xx, conflict, lost ack, or earlier uncertain send
 * cannot establish that no visit exists. */
export function definiteRejection(starting: VisitDraft, status: number, data: unknown): boolean {
  if (starting.uncertainHistory || !["pending","failed"].includes(starting.state) ||
      !data || typeof data !== "object") return false;
  const error = (data as { error?: unknown }).error;
  return (status === 400 && (error === "پیش‌نویس ویزیت معتبر نیست" || error === "شناسه پیش‌نویس معتبر نیست")) ||
    (status === 403 && error === "حساب یا سازمان پیش‌نویس با نشست فعال یکسان نیست") ||
    (status === 404 && error === "مشتری مورد نظر یافت نشد");
}
export function canStartOnline(online: boolean, scopeLoaded: boolean, draft: VisitDraft | null, customerId: number): boolean {
  return online && scopeLoaded && positiveId(customerId) &&
    (!draft || draft.customerId !== customerId || draft.state === "sent");
}
export function transition(current: VisitDraft | null, expected: ExpectedDraft, change: DraftChange): VisitDraft | null {
  if (expected === null ? current !== null :
      !current || current.clientActionId !== expected.clientActionId || current.revision !== expected.revision) {
    throw new Error("Draft changed in another tab");
  }
  if (change.kind === "save") {
    if (current || expected || change.draft.state !== "pending" || change.draft.attempted || change.draft.uncertainHistory || change.draft.revision !== 0) throw new Error("Existing draft");
    return change.draft;
  }
  if (!current) throw new Error("Draft unavailable");
  if (change.kind === "remove") {
    if (!canDiscard(current)) throw new Error("An uncertain draft must be reconciled");
    return null;
  }
  if (current.state === "sent" || (change.kind !== "send" && current.state !== "sending")) throw new Error("Invalid draft transition");
  const uncertainHistory = current.uncertainHistory || change.kind === "uncertain" ||
    (change.kind === "send" && (current.state === "sending" || current.state === "uncertain"));
  if (change.kind === "failed" && uncertainHistory) throw new Error("Uncertain action cannot be discarded as rejected");
  const next: VisitDraft = { ...current, revision: current.revision + 1, attempted: true, uncertainHistory,
    state: change.kind === "send" ? "sending" : change.kind };
  if (change.kind === "sent") {
    if (!validReceipt(change.receipt)) throw new Error("Invalid receipt");
    next.receipt = change.receipt;
  }
  return next;
}
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("Draft storage unavailable")); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onerror = () => reject(new Error("Draft storage unavailable"));
    let blocked = false;
    req.onblocked = () => { blocked = true; reject(new Error("Draft storage blocked")); };
    req.onsuccess = () => { if (blocked) req.result.close(); else resolve(req.result); };
  });
}
// Every compare-and-set reads and updates the single scope key in ONE
// readwrite transaction. No await between get and put/delete; resolve only
// after commit. This also prevents silent replacement from another tab.
async function transact(scope: DraftScope, expected?: ExpectedDraft, change?: DraftChange): Promise<VisitDraft | null> {
  const k = key(scope);
  const db = await open();
  try {
    return await new Promise<VisitDraft | null>((resolve, reject) => {
      const tx = db.transaction(STORE, change ? "readwrite" : "readonly");
      const store = tx.objectStore(STORE);
      const req = store.get(k);
      let value: VisitDraft | null = null;
      let failure: Error | null = null;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(failure ?? new Error("Draft transaction failed"));
      tx.onerror = () => { /* onabort reports failure */ };
      req.onsuccess = () => {
        try {
          value = validateStoredDraft(req.result, scope);
          if (change) {
            value = transition(value, expected ?? null, change);
            if (value) {
              validateStoredDraft(value, scope);
              if (change.kind === "save") store.add(value, k);
              else store.put(value, k);
            } else store.delete(k);
          }
        } catch (error) {
          failure = error instanceof Error ? error : new Error("Draft transaction failed");
          tx.abort();
        }
      };
    });
  } finally { db.close(); }
}
export const loadVisitDraft = (scope: DraftScope) => transact(scope);
export const changeVisitDraft = (scope: DraftScope, expected: ExpectedDraft, change: DraftChange) => transact(scope, expected, change);
