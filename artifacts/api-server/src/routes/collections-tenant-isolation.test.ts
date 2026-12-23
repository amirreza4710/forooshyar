import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import {
  collectionsTable,
  customersTable,
  db,
  organizationsTable,
  userOrganizationsTable,
  usersTable,
} from "@workspace/db";
import { inArray, or } from "drizzle-orm";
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
});
