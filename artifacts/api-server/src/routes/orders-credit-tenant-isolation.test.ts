import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import {
  customersTable,
  db,
  ordersTable,
  organizationsTable,
  productsTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import app from "../app";
import { cleanup, createTestProduct, createTestUser, tokenFor } from "../test/fixtures";

describe("credit order organization isolation", () => {
  it("rejects a foreign-organization customer, rolls back stock, and leaves the foreign balance unchanged", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      productIds: [] as number[],
      orderIds: [] as number[],
    };

    try {
      const user = await createTestUser();
      ids.userIds.push(user.id);
      const product = await createTestProduct(10, 1_000);
      ids.productIds.push(product.id);

      const tag = randomUUID();
      const [foreignOrg] = await db
        .insert(organizationsTable)
        .values({ name: `TEST-CREDIT-ORG-${tag}` })
        .returning();
      ids.organizationIds.push(foreignOrg!.id);
      expect(foreignOrg!.id).not.toBe(user.organizationId);

      const [foreignCustomer] = await db.insert(customersTable).values({
        organizationId: foreignOrg!.id,
        code: `TEST-CREDIT-CUST-${tag}`,
        name: "Synthetic credit customer",
        phone: "0000000000",
        creditLimit: 100_000,
        balance: 0,
      }).returning();
      ids.customerIds.push(foreignCustomer!.id);

      const res = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${tokenFor(user)}`)
        .send({
          customerId: foreignCustomer!.id,
          paymentMethod: "CREDIT",
          items: [{ productId: product.id, productName: product.name, qty: 1, price: 1_000 }],
        });

      // Capture any unintended order for cleanup before asserting the rejection.
      const orders = await db.select({ id: ordersTable.id }).from(ordersTable)
        .where(eq(ordersTable.userId, user.id));
      ids.orderIds.push(...orders.map((row) => row.id));

      expect(res.status).toBe(400);
      expect(res.body.error).toBe(`مشتری با شناسه ${foreignCustomer!.id} یافت نشد`);
      expect(orders).toEqual([]);

      const [unchangedProduct] = await db.select({ stock: productsTable.stock })
        .from(productsTable).where(eq(productsTable.id, product.id));
      expect(unchangedProduct?.stock).toBe(10);

      const [unchangedCustomer] = await db.select({ balance: customersTable.balance })
        .from(customersTable).where(eq(customersTable.id, foreignCustomer!.id));
      expect(unchangedCustomer?.balance).toBe(0);
    } finally {
      await cleanup(ids);
    }
  });
});
