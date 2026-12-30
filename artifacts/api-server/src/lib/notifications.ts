import type { Response } from "express";
import crypto from "crypto";
import { hasCurrentApprovedOrgMembership } from "./org-scope";

export interface AppNotification {
  id: string;
  type:
    | "order_created" | "order_updated" | "order_deleted"
    | "product_created" | "product_updated" | "product_deleted"
    | "customer_created" | "customer_updated" | "customer_deleted"
    | "collection_created" | "collection_updated" | "cheque_bounced"
    | "delivery_assigned" | "delivery_updated"
    | "automation_daily_summary" | "automation_rep_inactivity" | "automation_collection_reminder";
  message: string;
  actor: string;
  orgId?: number;
  timestamp: string;
  meta?: Record<string, unknown>;
}

type ScopedClient = { userId: number; orgId: number; pending: Promise<void>; queued: number };
const clients = new Map<Response, ScopedClient>();
const history: AppNotification[] = [];
const MAX_HISTORY = 100;
const MAX_QUEUED_DELIVERIES = 100;

function closeClient(client: Response): void {
  clients.delete(client);
  try { client.end(); } catch { /* already closed */ }
}

// Revalidate each recipient just before each new delivery. The local queue
// preserves order without making committed business operations await streams.
// Scope removal deletes the entry so queued work cannot write afterward.
function queueDelivery(client: Response, scope: ScopedClient, payload: string): void {
  if (scope.queued >= MAX_QUEUED_DELIVERIES) { closeClient(client); return; }
  scope.queued++;
  scope.pending = scope.pending.then(async () => {
    if (clients.get(client) !== scope) return;
    const allowed = await hasCurrentApprovedOrgMembership(scope.userId, scope.orgId);
    if (clients.get(client) !== scope) return;
    if (!allowed) { closeClient(client); return; }
    // Bound buffering: a slow client can reconnect and obtain scoped history.
    if (client.write(payload) === false) closeClient(client);
  }).catch(() => { if (clients.get(client) === scope) closeClient(client); })
    .finally(() => { scope.queued--; });
}

if (process.env.NODE_ENV !== "test") {
  setInterval(() => {
    for (const [client, scope] of clients) queueDelivery(client, scope, ": ping\n\n");
  }, 30000).unref();
}

export function addOrgClient(res: Response, orgId: number, userId: number): void {
  const scope: ScopedClient = { orgId, userId, pending: Promise.resolve(), queued: 0 };
  clients.set(res, scope);
  // Initial history is also an authorized data delivery, before later updates.
  queueDelivery(res, scope, `data: ${JSON.stringify({ type: "__history__", notifications: getHistory(orgId) })}\n\n`);
}

export function removeClient(res: Response): void { clients.delete(res); }

/** Local worker only; call after committed membership removal. Other workers
 * independently revalidate before their next data delivery. */
export function closeOrgMemberClients(userId: number, orgId: number): void {
  for (const [client, scope] of clients) {
    if (scope.userId === userId && scope.orgId === orgId) closeClient(client);
  }
}

export function getHistory(orgId?: number): AppNotification[] {
  return orgId === undefined
    ? [...history]
    : history.filter((notification) => notification.orgId === orgId);
}

export function broadcast(n: Omit<AppNotification, "id" | "timestamp">): void {
  const notif: AppNotification = {
    ...n,
    id: `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
    timestamp: new Date().toISOString(),
  };
  history.unshift(notif);
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;

  const payload = `data: ${JSON.stringify(notif)}\n\n`;
  for (const [client, scope] of clients) {
    if (n.orgId !== scope.orgId) continue;
    queueDelivery(client, scope, payload);
  }
}
