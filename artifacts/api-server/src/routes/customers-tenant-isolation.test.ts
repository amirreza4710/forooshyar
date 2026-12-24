import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq, inArray, or } from "drizzle-orm";
import {
  auditLogsTable,
  customersTable,
  db,
  organizationsTable,
  userOrganizationsTable,
  usersTable,
} from "@workspace/db";
import app from "../app";
import { defaultMembershipRole } from "../lib/organizations";
import { cleanup, tokenFor } from "../test/fixtures";

describe("customers organization isolation", () => {
  it("rejects foreign financial-field updates and accepts the same update only for the owning manager", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
    };
    const role = "مدیر عامل";

    async function seedTenant(creditLimit: number, balance: number) {
      const tag = randomUUID();
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-CUSTOMER-CREDIT-ORG-${tag}` }).returning();
      ids.organizationIds.push(org!.id);

      const [manager] = await db.insert(usersTable).values({
        username: `test_customer_credit_${tag}`,
        password: "not-a-real-hash",
        name: "Synthetic customer credit manager",
        role,
        organizationId: org!.id,
      }).returning();
      ids.userIds.push(manager!.id);
      await db.insert(userOrganizationsTable).values({
        userId: manager!.id, organizationId: org!.id,
        role: defaultMembershipRole(role),
        approvedBy: manager!.id, approvedAt: new Date(),
      });

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-CUSTOMER-CREDIT-CUST-${tag}`,
        name: `Synthetic customer ${tag}`,
        phone: "0000000000",
        address: `Synthetic address ${tag}`,
        organizationId: org!.id,
        creditLimit,
        balance,
      }).returning();
      ids.customerIds.push(customer!.id);
      return { org: org!, manager: manager!, customer: customer! };
    }

    async function auditRows() {
      // Only unique test tenant/actor IDs and exact synthetic customer entity IDs.
      // Include a misattributed or null-organization audit even if isolation regresses.
      return db.select().from(auditLogsTable)
        .where(or(
          inArray(auditLogsTable.organizationId, ids.organizationIds),
          inArray(auditLogsTable.userId, ids.userIds),
          and(eq(auditLogsTable.entity, "customer"),
            inArray(auditLogsTable.entityId, ids.customerIds.map(String))),
        )).orderBy(auditLogsTable.id);
    }

    try {
      const own = await seedTenant(70_000, 10_000);
      const foreign = await seedTenant(100_000, 20_000);
      expect(foreign.org.id).not.toBe(own.org.id);
      expect(foreign.customer.id).not.toBe(own.customer.id);

      async function snapshot() {
        const [ownCustomer] = await db.select().from(customersTable)
          .where(eq(customersTable.id, own.customer.id));
        const [foreignCustomer] = await db.select().from(customersTable)
          .where(eq(customersTable.id, foreign.customer.id));
        return { ownCustomer, foreignCustomer, audit: await auditRows() };
      }

      const before = await snapshot();
      expect(before.ownCustomer).toMatchObject({
        organizationId: own.org.id, creditLimit: 70_000, balance: 10_000, deletedAt: null,
      });
      expect(before.foreignCustomer).toMatchObject({
        organizationId: foreign.org.id, creditLimit: 100_000, balance: 20_000, deletedAt: null,
      });
      expect(before.audit).toEqual([]);

      const payload = { creditLimit: 50_000, balance: 30_000 };
      const submit = (token: string) => request(app).patch(`/api/customers/${foreign.customer.id}`)
        .set("Authorization", `Bearer ${token}`).send(payload);
      const denied = await submit(tokenFor(own.manager, own.org.id));
      expect(denied.status).toBe(404);
      expect(denied.body).toEqual({ error: "Customer not found" });
      expect(await snapshot()).toEqual(before);

      // Positive control: same path and payload, but authorized owning manager.
      const accepted = await submit(tokenFor(foreign.manager, foreign.org.id));
      expect(accepted.status).toBe(200);

      const after = await snapshot();
      expect(after.ownCustomer).toEqual(before.ownCustomer);
      // The schema has no updatedAt column; no fields other than the requested ones change.
      const expected = { ...before.foreignCustomer!, ...payload };
      expect(after.foreignCustomer).toEqual(expected);
      expect(accepted.body).toEqual({ ...expected, createdAt: expected.createdAt.toISOString() });
      expect(after.audit).toHaveLength(1);
      const audit = after.audit[0]!;
      expect(audit).toMatchObject({
        organizationId: foreign.org.id,
        userId: foreign.manager.id,
        actorName: foreign.manager.name,
        action: "CUSTOMER_UPDATE",
        entity: "customer",
        entityId: String(foreign.customer.id),
      });
      expect(JSON.parse(audit.details!)).toEqual(payload);
    } finally {
      try {
        // Capture and remove only exact synthetic audit IDs before their parent tenants.
        if (ids.organizationIds.length > 0) {
          for (const audit of await auditRows()) {
            await db.delete(auditLogsTable).where(eq(auditLogsTable.id, audit.id));
          }
        }
      } finally {
        await cleanup(ids);
      }
    }
  });
});
