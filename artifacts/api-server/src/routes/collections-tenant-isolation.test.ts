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
});
