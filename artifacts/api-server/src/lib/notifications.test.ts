import { vi, describe, it, expect, afterEach } from "vitest";
import type { Response } from "express";
import { addOrgClient, closeOrgMemberClients, removeClient, getHistory, broadcast } from "./notifications";
import { hasCurrentApprovedOrgMembership } from "./org-scope";

vi.mock("./org-scope", () => ({ hasCurrentApprovedOrgMembership: vi.fn().mockResolvedValue(true) }));

describe("scoped organization notifications", () => {
  const clients: Response[] = [];
  const createClient = () => {
    const response = { write: vi.fn().mockReturnValue(true), end: vi.fn() } as unknown as Response;
    clients.push(response);
    return response;
  };
  afterEach(() => { for (const client of clients) removeClient(client); clients.length = 0; vi.clearAllMocks(); });

  it("delivers scoped history and ordinary approved notification updates in order", async () => {
    const one = createClient(), two = createClient();
    addOrgClient(one, 1, 11); addOrgClient(two, 1, 12);
    broadcast({ type: "order_created", message: "first", actor: "fixture", orgId: 1 });
    broadcast({ type: "order_updated", message: "second", actor: "fixture", orgId: 1 });
    await vi.waitFor(() => { expect(one.write).toHaveBeenCalledTimes(3); expect(two.write).toHaveBeenCalledTimes(3); });
    const calls = vi.mocked(one.write as any).mock.calls;
    expect(calls[0][0]).toContain("__history__"); expect(calls[1][0]).toContain("first"); expect(calls[2][0]).toContain("second");
    expect(vi.mocked(hasCurrentApprovedOrgMembership).mock.calls.filter(([user, org]) => user === 11 && org === 1)).toHaveLength(3);
  });
  it("closes only the ended membership while retaining another approved organization", async () => {
    const ended = createClient(), retained = createClient();
    addOrgClient(ended, 1, 11); addOrgClient(retained, 2, 11);
    await vi.waitFor(() => { expect(ended.write).toHaveBeenCalledTimes(1); expect(retained.write).toHaveBeenCalledTimes(1); });
    closeOrgMemberClients(11, 1);
    expect(ended.end).toHaveBeenCalledTimes(1); expect(retained.end).not.toHaveBeenCalled();
    broadcast({ type: "order_created", message: "retained", actor: "fixture", orgId: 2 });
    await vi.waitFor(() => expect(retained.write).toHaveBeenCalledTimes(2));
  });
  it("ends a stream when the current membership is no longer available during delivery", async () => {
    const client = createClient();
    addOrgClient(client, 1, 11);
    await vi.waitFor(() => expect(client.write).toHaveBeenCalledTimes(1));
    vi.mocked(hasCurrentApprovedOrgMembership).mockResolvedValueOnce(false);
    broadcast({ type: "order_updated", message: "ordinary lifecycle", actor: "fixture", orgId: 1 });
    await vi.waitFor(() => expect(client.end).toHaveBeenCalledTimes(1));
    expect(client.write).toHaveBeenCalledTimes(1);
  });
  it("continues ordinary scoped delivery after a connection closes", async () => {
    const closed = createClient(), retained = createClient();
    addOrgClient(closed, 1, 11); addOrgClient(retained, 1, 12);
    await vi.waitFor(() => { expect(closed.write).toHaveBeenCalledTimes(1); expect(retained.write).toHaveBeenCalledTimes(1); });
    removeClient(closed);
    broadcast({ type: "order_created", message: "test", actor: "fixture", orgId: 1 });
    await vi.waitFor(() => expect(retained.write).toHaveBeenCalledTimes(2));
    expect(closed.write).toHaveBeenCalledTimes(1);
  });
  it("keeps healthy scoped delivery when another connection write fails", async () => {
    const broken = createClient(), healthy = createClient();
    addOrgClient(broken, 1, 11); addOrgClient(healthy, 1, 12);
    await vi.waitFor(() => { expect(broken.write).toHaveBeenCalledTimes(1); expect(healthy.write).toHaveBeenCalledTimes(1); });
    vi.mocked(broken.write as any).mockImplementationOnce(() => { throw new Error("fixture write failure"); });
    broadcast({ type: "order_created", message: "ordinary update", actor: "fixture", orgId: 1 });
    await vi.waitFor(() => { expect(broken.end).toHaveBeenCalledTimes(1); expect(healthy.write).toHaveBeenCalledTimes(2); });
    broadcast({ type: "order_updated", message: "next update", actor: "fixture", orgId: 1 });
    await vi.waitFor(() => expect(healthy.write).toHaveBeenCalledTimes(3));
    expect(broken.write).toHaveBeenCalledTimes(2);
  });
  it("maintains the bounded scoped history", () => {
    for (let i = 0; i < 105; i++) broadcast({ type: "product_created", message: `msg ${i}`, actor: "fixture", orgId: 1 });
    const history = getHistory(1);
    expect(history).toHaveLength(100); expect(history[0].message).toBe("msg 104");
    expect(history[0].id).toBeDefined(); expect(history[0].timestamp).toBeDefined();
  });
});
