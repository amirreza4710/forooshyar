import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import {
  collectionsTable,
  customersTable,
  db,
  ordersTable,
  organizationsTable,
  userOrganizationsTable,
  usersTable,
} from "@workspace/db";
import { eq, inArray, or } from "drizzle-orm";
import app from "../app";
import { defaultMembershipRole } from "../lib/organizations";
import { cleanup, tokenFor } from "../test/fixtures";

describe("collections organization isolation", () => {
  it("scopes the collection list and totals to the user's active organization", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      collectionIds: [] as number[],
    };
    const role = "مدیر عامل";

    async function seedOrganization(amount: number) {
      const tag = randomUUID();
      const [org] = await db
        .insert(organizationsTable)
        .values({ name: `TEST-COLLECTIONS-ORG-${tag}` })
        .returning();
      ids.organizationIds.push(org!.id);

      const [user] = await db.insert(usersTable).values({
        username: `test_collections_${tag}`,
        password: "not-a-real-hash",
        name: "کاربر تست وصولی",
        role,
        organizationId: org!.id,
      }).returning();
      ids.userIds.push(user!.id);
      await db.insert(userOrganizationsTable).values({
        userId: user!.id,
        organizationId: org!.id,
        role: defaultMembershipRole(role),
        approvedBy: user!.id,
        approvedAt: new Date(),
      });

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-COLLECTIONS-CUST-${tag}`,
        name: "مشتری تست وصولی",
        phone: "0000000000",
        organizationId: org!.id,
      }).returning();
      ids.customerIds.push(customer!.id);

      const [collection] = await db.insert(collectionsTable).values({
        organizationId: org!.id,
        code: `TEST-COLLECTION-${tag}`,
        customerId: customer!.id,
        customerName: customer!.name,
        userId: user!.id,
        collectorName: user!.name,
        method: "CASH",
        status: "CLEARED",
        amount,
      }).returning();
      ids.collectionIds.push(collection!.id);
      return { token: tokenFor(user!, org!.id), collectionId: collection!.id, amount };
    }

    try {
      const first = await seedOrganization(40_000);
      const second = await seedOrganization(90_000);

      for (const tenant of [first, second]) {
        const authorization = `Bearer ${tenant.token}`;
        const list = await request(app).get("/api/collections").set("Authorization", authorization);
        expect(list.status).toBe(200);
        expect(list.body.map((row: { id: number }) => row.id)).toEqual([tenant.collectionId]);

        const summary = await request(app).get("/api/collections/stats/summary").set("Authorization", authorization);
        expect(summary.status).toBe(200);
        expect(summary.body.totalCollected).toBe(tenant.amount);
      }
    } finally {
      await cleanup(ids);
    }
  });

  it("rejects a collection for a foreign-organization customer without creating a collection or changing either balance", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      collectionIds: [] as number[],
    };
    const role = "مدیر عامل";

    async function seedCustomer(balance: number) {
      const tag = randomUUID();
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-COLLECTIONS-WRITE-ORG-${tag}` }).returning();
      ids.organizationIds.push(org!.id);

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-COLLECTIONS-WRITE-CUST-${tag}`,
        name: "Synthetic collections write customer",
        phone: "0000000000",
        organizationId: org!.id,
        balance,
      }).returning();
      ids.customerIds.push(customer!.id);
      return { org: org!, customer: customer! };
    }

    async function captureCollections() {
      // Only a unique synthetic actor and the two exact test customer IDs.
      const rows = await db.select({ id: collectionsTable.id }).from(collectionsTable)
        .where(or(inArray(collectionsTable.userId, ids.userIds),
          inArray(collectionsTable.customerId, ids.customerIds)));
      ids.collectionIds = rows.map((row) => row.id);
      return rows;
    }

    let attemptedWrite = false;
    try {
      const own = await seedCustomer(12_000);
      const foreign = await seedCustomer(45_000);
      expect(foreign.org.id).not.toBe(own.org.id);

      const [actor] = await db.insert(usersTable).values({
        username: `test_collections_write_${randomUUID()}`,
        password: "not-a-real-hash",
        name: "Synthetic collections write actor",
        role,
        organizationId: own.org.id,
      }).returning();
      ids.userIds.push(actor!.id);
      await db.insert(userOrganizationsTable).values({
        userId: actor!.id,
        organizationId: own.org.id,
        role: defaultMembershipRole(role),
        approvedBy: actor!.id,
        approvedAt: new Date(),
      });

      attemptedWrite = true;
      const response = await request(app).post("/api/collections")
        .set("Authorization", `Bearer ${tokenFor(actor!, own.org.id)}`)
        .send({ customerId: foreign.customer.id, method: "CASH", amount: 5_000 });

      const collections = await captureCollections();
      expect(response.status).toBe(404);
      expect(response.body.error).toBe("مشتری مورد نظر یافت نشد");
      expect(collections).toEqual([]);

      const balances = await db.select({
        id: customersTable.id,
        balance: customersTable.balance,
      }).from(customersTable).where(inArray(customersTable.id, ids.customerIds));
      expect(balances).toHaveLength(2);
      expect(balances.find((row) => row.id === own.customer.id)?.balance).toBe(12_000);
      expect(balances.find((row) => row.id === foreign.customer.id)?.balance).toBe(45_000);
    } finally {
      try {
        // Capture any unintended write even if the request or an assertion throws.
        if (attemptedWrite) await captureCollections();
      } finally {
        await cleanup(ids);
      }
    }
  });

  it("rejects a foreign-organization cheque update without changing the collection or customer balance", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      orderIds: [] as number[],
      collectionIds: [] as number[],
    };
    const role = "مدیر عامل";

    async function seedManager() {
      const tag = randomUUID();
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-COLLECTIONS-PATCH-ORG-${tag}` }).returning();
      ids.organizationIds.push(org!.id);

      const [manager] = await db.insert(usersTable).values({
        username: `test_collections_patch_${tag}`,
        password: "not-a-real-hash",
        name: "Synthetic collections patch manager",
        role,
        organizationId: org!.id,
      }).returning();
      ids.userIds.push(manager!.id);
      await db.insert(userOrganizationsTable).values({
        userId: manager!.id,
        organizationId: org!.id,
        role: defaultMembershipRole(role),
        approvedBy: manager!.id,
        approvedAt: new Date(),
      });
      return { org: org!, manager: manager! };
    }

    try {
      const own = await seedManager();
      const foreign = await seedManager();
      expect(foreign.org.id).not.toBe(own.org.id);

      const tag = randomUUID();
      const originalNotes = `TEST-COLLECTIONS-PATCH-NOTES-${tag}`;
      const [customer] = await db.insert(customersTable).values({
        code: `TEST-COLLECTIONS-PATCH-CUST-${tag}`,
        name: "Synthetic collections patch customer",
        phone: "0000000000",
        organizationId: foreign.org.id,
        balance: 50_000,
      }).returning();
      ids.customerIds.push(customer!.id);

      // A consistent ledger: 80,000 deferred order minus 30,000 cleared cheque.
      const [order] = await db.insert(ordersTable).values({
        code: `TEST-COLLECTIONS-PATCH-ORDER-${tag}`,
        organizationId: foreign.org.id,
        customerId: customer!.id,
        customerName: customer!.name,
        userId: foreign.manager.id,
        repName: foreign.manager.name,
        subtotal: 80_000,
        total: 80_000,
        paymentMethod: "CREDIT",
        status: "تایید شده",
        items: [],
      }).returning();
      ids.orderIds.push(order!.id);

      const [collection] = await db.insert(collectionsTable).values({
        code: `TEST-COLLECTIONS-PATCH-COL-${tag}`,
        organizationId: foreign.org.id,
        customerId: customer!.id,
        customerName: customer!.name,
        orderId: order!.id,
        userId: foreign.manager.id,
        collectorName: foreign.manager.name,
        method: "CHEQUE",
        chequeNumber: `TEST-${tag}`,
        status: "CLEARED",
        amount: 30_000,
        notes: originalNotes,
      }).returning();
      ids.collectionIds.push(collection!.id);

      const [before] = await db.select().from(collectionsTable)
        .where(eq(collectionsTable.id, collection!.id));
      const [beforeCustomer] = await db.select({ balance: customersTable.balance })
        .from(customersTable).where(eq(customersTable.id, customer!.id));
      expect(before).toMatchObject({
        organizationId: foreign.org.id, status: "CLEARED", notes: originalNotes,
        amount: 30_000, deletedAt: null, method: "CHEQUE",
      });
      expect(beforeCustomer?.balance).toBe(50_000);

      const response = await request(app).patch(`/api/collections/${collection!.id}`)
        .set("Authorization", `Bearer ${tokenFor(own.manager, own.org.id)}`)
        .send({ status: "BOUNCED", notes: `TEST-COLLECTIONS-PATCH-DENIED-${tag}` });
      expect(response.status).toBe(404);
      expect(response.body.error).toBe("رکورد وصولی یافت نشد");

      const [after] = await db.select().from(collectionsTable)
        .where(eq(collectionsTable.id, collection!.id));
      const [afterCustomer] = await db.select({ balance: customersTable.balance })
        .from(customersTable).where(eq(customersTable.id, customer!.id));
      expect(after).toEqual(before);
      expect(afterCustomer?.balance).toBe(50_000);
    } finally {
      // Only exact IDs created in this test, collection before order/customer.
      await cleanup(ids);
    }
  });

  it("rejects a foreign-organization collection deletion without changing the collection or customer balance", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      orderIds: [] as number[],
      collectionIds: [] as number[],
    };
    const role = "مدیر عامل";

    async function seedManager() {
      const tag = randomUUID();
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-COLLECTIONS-DELETE-ORG-${tag}` }).returning();
      ids.organizationIds.push(org!.id);

      const [manager] = await db.insert(usersTable).values({
        username: `test_collections_delete_${tag}`,
        password: "not-a-real-hash",
        name: "Synthetic collections delete manager",
        role,
        organizationId: org!.id,
      }).returning();
      ids.userIds.push(manager!.id);
      await db.insert(userOrganizationsTable).values({
        userId: manager!.id,
        organizationId: org!.id,
        role: defaultMembershipRole(role),
        approvedBy: manager!.id,
        approvedAt: new Date(),
      });
      return { org: org!, manager: manager! };
    }

    try {
      const own = await seedManager();
      const foreign = await seedManager();
      expect(foreign.org.id).not.toBe(own.org.id);

      const tag = randomUUID();
      const originalNotes = `TEST-COLLECTIONS-DELETE-NOTES-${tag}`;
      const [customer] = await db.insert(customersTable).values({
        code: `TEST-COLLECTIONS-DELETE-CUST-${tag}`,
        name: "Synthetic collections delete customer",
        phone: "0000000000",
        organizationId: foreign.org.id,
        balance: 50_000,
      }).returning();
      ids.customerIds.push(customer!.id);

      // A consistent ledger: 80,000 deferred order minus 30,000 cleared receipt.
      const [order] = await db.insert(ordersTable).values({
        code: `TEST-COLLECTIONS-DELETE-ORDER-${tag}`,
        organizationId: foreign.org.id,
        customerId: customer!.id,
        customerName: customer!.name,
        userId: foreign.manager.id,
        repName: foreign.manager.name,
        subtotal: 80_000,
        total: 80_000,
        paymentMethod: "CREDIT",
        status: "تایید شده",
        items: [],
      }).returning();
      ids.orderIds.push(order!.id);

      const [collection] = await db.insert(collectionsTable).values({
        code: `TEST-COLLECTIONS-DELETE-COL-${tag}`,
        organizationId: foreign.org.id,
        customerId: customer!.id,
        customerName: customer!.name,
        orderId: order!.id,
        userId: foreign.manager.id,
        collectorName: foreign.manager.name,
        method: "CASH",
        status: "CLEARED",
        amount: 30_000,
        notes: originalNotes,
      }).returning();
      ids.collectionIds.push(collection!.id);

      const [before] = await db.select().from(collectionsTable)
        .where(eq(collectionsTable.id, collection!.id));
      const [beforeCustomer] = await db.select({ balance: customersTable.balance })
        .from(customersTable).where(eq(customersTable.id, customer!.id));
      expect(before).toMatchObject({
        organizationId: foreign.org.id, status: "CLEARED", notes: originalNotes,
        amount: 30_000, deletedAt: null, method: "CASH",
      });
      expect(beforeCustomer?.balance).toBe(50_000);

      const response = await request(app).delete(`/api/collections/${collection!.id}`)
        .set("Authorization", `Bearer ${tokenFor(own.manager, own.org.id)}`);
      expect(response.status).toBe(404);
      expect(response.body.error).toBe("رکورد وصولی یافت نشد");

      // Query the exact row even if it has been soft-deleted.
      const [after] = await db.select().from(collectionsTable)
        .where(eq(collectionsTable.id, collection!.id));
      const [afterCustomer] = await db.select({ balance: customersTable.balance })
        .from(customersTable).where(eq(customersTable.id, customer!.id));
      expect(after).toEqual(before);
      expect(afterCustomer?.balance).toBe(50_000);
    } finally {
      // Only exact IDs created in this test, collection before order/customer.
      await cleanup(ids);
    }
  });
});
