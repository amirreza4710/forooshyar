import { describe, it, expect, vi } from "vitest";
import { customFetch, setAuthTokenGetter } from "./custom-fetch";
import { createDemoMockResponse } from "./demo-mock";

async function readJson(res: Response | null) {
  expect(res).not.toBeNull();
  return res!.json();
}

describe("createDemoMockResponse", () => {
  it("returns array and summary contracts for visits endpoints", async () => {
    const visits = await readJson(createDemoMockResponse("/api/visits", "GET"));
    expect(Array.isArray(visits)).toBe(true);
    expect(visits.length).toBeGreaterThanOrEqual(2);
    expect(visits[0]).toHaveProperty("code");
    expect(visits[0]).toHaveProperty("status");

    const summary = await readJson(createDemoMockResponse("/api/visits/stats/summary", "GET"));
    expect(typeof summary.conversionRate).toBe("number");
    expect(summary.totalVisits).toBeGreaterThanOrEqual(1);
  });

  it("returns array and summary contracts for targets endpoints", async () => {
    const targets = await readJson(createDemoMockResponse("/api/targets", "GET"));
    expect(Array.isArray(targets)).toBe(true);
    expect(targets[0]).toHaveProperty("targetAmount");
    expect(targets[0]).toHaveProperty("achievementRate");

    const summary = await readJson(createDemoMockResponse("/api/targets/stats/summary", "GET"));
    expect(typeof summary.overallAchievementRate).toBe("number");
  });

  it("matches OpenAPI DashboardSummary, Order, Customer, and Settings schemas", async () => {
    const dash = await readJson(createDemoMockResponse("/api/dashboard/summary", "GET"));
    expect(typeof dash.orderCount).toBe("number");
    expect(typeof dash.customerCount).toBe("number");
    expect(typeof dash.productCount).toBe("number");
    expect(Array.isArray(dash.recentOrders)).toBe(true);
    expect(dash.recentOrders[0].items[0]).toHaveProperty("qty");
    expect(dash.recentOrders[0].items[0]).toHaveProperty("price");

    const chart = await readJson(createDemoMockResponse("/api/dashboard/sales-chart", "GET"));
    expect(Array.isArray(chart)).toBe(true);
    expect(chart[0]).toHaveProperty("label");
    expect(typeof chart[0].value).toBe("number");

    const customers = await readJson(createDemoMockResponse("/api/customers", "GET"));
    expect(Array.isArray(customers)).toBe(true);
    expect(typeof customers[0].creditLimit).toBe("number");

    const settings = await readJson(createDemoMockResponse("/api/settings", "GET"));
    expect(settings.businessName).toBe("فروشیار پلاس");
    expect(settings.currency).toBe("ریال");
    expect(typeof dash.grossProfit).toBe("number");
    expect(typeof dash.lowStockCount).toBe("number");
  });

  it("supports Wave 2 collections, deliveries, commissions, and alerts contracts", async () => {
    const collections = await readJson(createDemoMockResponse("/api/collections", "GET"));
    expect(Array.isArray(collections)).toBe(true);
    expect(collections[0]).toHaveProperty("method");

    const sheet = await readJson(createDemoMockResponse("/api/deliveries/loading-sheet", "GET"));
    expect(Array.isArray(sheet)).toBe(true);
    expect(typeof sheet[0].packsCount).toBe("number");

    const commissions = await readJson(createDemoMockResponse("/api/commissions/summary", "GET"));
    expect(Array.isArray(commissions)).toBe(true);
    expect(typeof commissions[0].earnedCommission).toBe("number");

    const alerts = await readJson(createDemoMockResponse("/api/alerts/summary", "GET"));
    expect(typeof alerts.totalAlerts).toBe("number");
    expect(Array.isArray(alerts.alerts)).toBe(true);
  });
});

describe("demo collection approval by logged-in demo account", () => {
  async function login(username: string, password = "1234") {
    const response = await readJson(createDemoMockResponse("/api/auth/login", "POST", { username, password }));
    return { authorization: `Bearer ${response.token}`, user: response.user };
  }
  it.each([
    ["امیررضا", true], ["حسام", true], ["امیرمحمد", false], ["رضا", false], ["admin", true],
  ] as const)("demo initial collection status reflects account %s", async (username, finance) => {
    const session = await login(username, username === "admin" ? "admin" : "1234");
    const me = await readJson(createDemoMockResponse("/api/auth/me", "GET", undefined, session.authorization));
    expect(me.id).toBe(session.user.id);
    const manager = await login("امیررضا");
    for (const method of ["CASH", "CARD", "CHEQUE"]) {
      const response = createDemoMockResponse("/api/collections", "POST", { customerId: 1, method, amount: 1000, chequeNumber: "TEST" }, session.authorization);
      expect(response?.status).toBe(201);
      const record = await readJson(response);
      expect(record).toMatchObject({ userId: session.user.id, method, status: finance && method !== "CHEQUE" ? "CLEARED" : "PENDING" });
      expect(createDemoMockResponse(`/api/collections/${record.id}`, "DELETE", undefined, manager.authorization)?.status).toBe(204);
    }
  });
  it("rep cash and card await finance, reject bounce and deletion by rep", async () => {
    const rep = await login("امیرمحمد");
    const manager = await login("حسام");
    for (const method of ["CASH", "CARD"]) {
      const created = await readJson(createDemoMockResponse("/api/collections", "POST", { customerId: 1, amount: 1000, method }, rep.authorization));
      const path = `/api/collections/${created.id}`;
      expect(created.status).toBe("PENDING");
      expect(createDemoMockResponse(path, "PATCH", { status: "CLEARED" }, rep.authorization)?.status).toBe(403);
      expect(createDemoMockResponse(path, "DELETE", undefined, rep.authorization)?.status).toBe(403);
      expect(createDemoMockResponse(path, "PATCH", { status: "BOUNCED" }, manager.authorization)?.status).toBe(400);
      const approved = await readJson(createDemoMockResponse(path, "PATCH", { status: "CLEARED" }, manager.authorization));
      expect(approved).toMatchObject({ id: created.id, method, status: "CLEARED", userId: rep.user.id });
      const list = await readJson(createDemoMockResponse("/api/collections", "GET", undefined, manager.authorization));
      expect(list).toEqual(expect.arrayContaining([expect.objectContaining({ id: created.id, status: "CLEARED" })]));
      expect(createDemoMockResponse(path, "DELETE", undefined, manager.authorization)?.status).toBe(204);
    }
  });
  it.each([undefined, "Bearer demo-jwt-token-123456", "Bearer arbitrary-production-token"])("unknown demo identity cannot create privileged collections", authorization => {
    expect(createDemoMockResponse("/api/collections", "POST", { customerId: 1, method: "CASH", amount: 1000 }, authorization)?.status).toBe(401);
    expect(createDemoMockResponse("/api/collections/1", "PATCH", { status: "CLEARED" }, authorization)?.status).toBe(401);
    expect(createDemoMockResponse("/api/collections/1", "DELETE", undefined, authorization)?.status).toBe(401);
  });
});

it("customFetch passes the authenticated demo bearer identity without sending a network request", async () => {
  vi.stubEnv("VITE_DEMO_MODE", "true");
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  let token: string | null = null;
  setAuthTokenGetter(() => token);
  try {
    const rep = await customFetch<{ token: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ username: "امیرمحمد", password: "1234" }) });
    token = rep.token;
    const created = await customFetch<{ id: number; status: string; userId: number }>("/api/collections", { method: "POST", body: JSON.stringify({ customerId: 1, amount: 1500, method: "CARD" }) });
    expect(created).toMatchObject({ status: "PENDING", userId: 2 });
    await expect(customFetch(`/api/collections/${created.id}`, { method: "PATCH", body: JSON.stringify({ status: "CLEARED" }) })).rejects.toMatchObject({ status: 403 });
    const manager = await customFetch<{ token: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ username: "حسام", password: "1234" }) });
    token = manager.token;
    expect(manager.token).not.toBe(rep.token);
    const approved = await customFetch<{ id: number; status: string; userId: number }>(`/api/collections/${created.id}`, { method: "PATCH", body: JSON.stringify({ status: "CLEARED" }) });
    expect(approved).toMatchObject({ id: created.id, status: "CLEARED", userId: 2 });
    await customFetch(`/api/collections/${created.id}`, { method: "DELETE" });
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    setAuthTokenGetter(null);
    fetchSpy.mockRestore();
    vi.unstubAllEnvs();
  }
});
