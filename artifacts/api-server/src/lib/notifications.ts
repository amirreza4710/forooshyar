import type { Response } from "express";
import crypto from "crypto";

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

const clients = new Map<Response, number | undefined>();
const history: AppNotification[] = [];
const MAX_HISTORY = 100;

// Heartbeat to keep SSE connections alive through reverse proxies (e.g. Nginx 60s timeout)
if (process.env.NODE_ENV !== "test") {
  setInterval(() => {
    for (const client of clients.keys()) {
      try {
        client.write(": ping\n\n");
      } catch {
        clients.delete(client);
      }
    }
  }, 30000).unref();
}

export function addClient(res: Response): void {
  clients.set(res, undefined);
}

export function addOrgClient(res: Response, orgId: number): void {
  clients.set(res, orgId);
}

export function removeClient(res: Response): void {
  clients.delete(res);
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
  for (const [client, clientOrgId] of clients) {
    if (clientOrgId !== undefined && n.orgId !== clientOrgId) continue;
    try {
      client.write(payload);
    } catch {
      clients.delete(client);
    }
  }
}
