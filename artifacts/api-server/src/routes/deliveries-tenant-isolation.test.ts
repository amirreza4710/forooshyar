import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import {
  customersTable,
  db,
  deliveriesTable,
  ordersTable,
  organizationsTable,
  productsTable,
  userOrganizationsTable,
  usersTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import app from "../app";
import { defaultMembershipRole } from "../lib/organizations";
import { cleanup, tokenFor } from "../test/fixtures";

describe("deliveries organization isolation", () => {
  it("rejects a foreign-organization partial return without changing delivery, order, stock or balance", async () => {
    const ids = {
      organizationIds: [] as number[],
      userIds: [] as number[],
      customerIds: [] as number[],
      productIds: [] as number[],
      orderIds: [] as number[],
      deliveryIds: [] as number[],
    };

    async function seedUser(organizationId: number, role: string) {
      const [user] = await db.insert(usersTable).values({
        username: `test_delivery_return_${randomUUID()}`,
        password: "not-a-real-hash",
        name: "Synthetic delivery return user",
        role,
        organizationId,
      }).returning();
      ids.userIds.push(user!.id);
      await db.insert(userOrganizationsTable).values({
        userId: user!.id,
        organizationId,
        role: defaultMembershipRole(role),
        approvedBy: user!.id,
        approvedAt: new Date(),
      });
      return user!;
    }

    async function seedManager() {
      const [org] = await db.insert(organizationsTable)
        .values({ name: `TEST-DELIVERY-RETURN-ORG-${randomUUID()}` }).returning();
      ids.organizationIds.push(org!.id);
      const manager = await seedUser(org!.id, "مدیر عامل");
      return { org: org!, manager };
    }

    try {
      const own = await seedManager();
      const foreign = await seedManager();
      expect(foreign.org.id).not.toBe(own.org.id);
      const driver = await seedUser(foreign.org.id, "موزع / راننده");
      const tag = randomUUID();
      const originalNote = `TEST-DELIVERY-RETURN-NOTE-${tag}`;

      const [customer] = await db.insert(customersTable).values({
        code: `TEST-DELIVERY-RETURN-CUST-${tag}`,
        name: "Synthetic delivery return customer",
        phone: "0000000000",
        organizationId: foreign.org.id,
        balance: 80_000,
      }).returning();
      ids.customerIds.push(customer!.id);

      // Eight units already sold from an initial 100, on an unpaid credit order.
      const [product] = await db.insert(productsTable).values({
        code: `TEST-DELIVERY-RETURN-PROD-${tag}`,
        name: "Synthetic delivery return product",
        category: "TEST",
        price: 10_000,
        stock: 92,
        organizationId: foreign.org.id,
      }).returning();
      ids.productIds.push(product!.id);

      const [order] = await db.insert(ordersTable).values({
        code: `TEST-DELIVERY-RETURN-ORDER-${tag}`,
        organizationId: foreign.org.id,
        customerId: customer!.id,
        customerName: customer!.name,
        userId: foreign.manager.id,
        repName: foreign.manager.name,
        subtotal: 80_000,
        total: 80_000,
        paymentMethod: "CREDIT",
        status: "تایید شده",
        items: [{ productId: product!.id, productName: product!.name, qty: 8, price: 10_000 }],
      }).returning();
      ids.orderIds.push(order!.id);

      const [delivery] = await db.insert(deliveriesTable).values({
        code: `TEST-DELIVERY-RETURN-DLV-${tag}`,
        organizationId: foreign.org.id,
        orderId: order!.id,
        orderCode: order!.code,
        customerId: customer!.id,
        customerName: customer!.name,
        driverId: driver.id,
        driverName: driver.name,
        status: "ASSIGNED",
        returnedItems: [],
        returnedAmount: 0,
        signatureNote: originalNote,
      }).returning();
      ids.deliveryIds.push(delivery!.id);

      async function snapshot() {
        const [deliveryRow] = await db.select().from(deliveriesTable)
          .where(eq(deliveriesTable.id, delivery!.id));
        const [orderRow] = await db.select().from(ordersTable)
          .where(eq(ordersTable.id, order!.id));
        const [productRow] = await db.select().from(productsTable)
          .where(eq(productsTable.id, product!.id));
        const [customerRow] = await db.select().from(customersTable)
          .where(eq(customersTable.id, customer!.id));
        return { deliveryRow, orderRow, productRow, customerRow };
      }

      const before = await snapshot();
      expect(before.deliveryRow).toMatchObject({
        organizationId: foreign.org.id, orderId: order!.id, driverId: driver.id,
        status: "ASSIGNED", signatureNote: originalNote, returnedItems: [],
        returnedAmount: 0, deliveredAt: null, deletedAt: null,
      });
      expect(before.orderRow).toMatchObject({
        organizationId: foreign.org.id, customerId: customer!.id,
        subtotal: 80_000, total: 80_000, paymentMethod: "CREDIT",
        status: "تایید شده", deletedAt: null,
      });
      expect(before.productRow).toMatchObject({ organizationId: foreign.org.id, stock: 92 });
      expect(before.customerRow).toMatchObject({ organizationId: foreign.org.id, balance: 80_000 });

      const response = await request(app).patch(`/api/deliveries/${delivery!.id}`)
        .set("Authorization", `Bearer ${tokenFor(own.manager, own.org.id)}`)
        .send({
          status: "PARTIAL_RETURN",
          returnedItems: [{
            productId: product!.id, productName: product!.name, qty: 2, price: 10_000, restock: true,
          }],
          signatureNote: `TEST-DELIVERY-RETURN-DENIED-${tag}`,
        });
      expect(response.status).toBe(404);
      expect(response.body.error).toBe("حواله ارسال یافت نشد");

      // Read exact IDs without filtering soft-deletes or reducing the compared rows.
      expect(await snapshot()).toEqual(before);
    } finally {
      // Only exact synthetic IDs; shared cleanup removes delivery before order and parents.
      await cleanup(ids);
    }
  });
});
