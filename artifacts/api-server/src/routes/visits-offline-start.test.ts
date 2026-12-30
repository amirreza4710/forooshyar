import { describe, expect, it } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { auditLogsTable, customersTable, db, organizationsTable, userOrganizationsTable, usersTable, visitsTable } from "@workspace/db";
import app from "../app";
import { cleanup, tokenFor } from "../test/fixtures";

describe("ordinary offline visit-start action", () => {
  it("commits one visit for concurrent identical submissions, remembers the receipt after visit updates, and preserves legacy start", async () => {
    const orgIds: number[] = [], userIds: number[] = [], customerIds: number[] = [];
    const action = randomUUID();
    try {
      const [org] = await db.insert(organizationsTable).values({ name: "TEST-OFFLINE-VISIT-" + randomUUID() }).returning();
      orgIds.push(org!.id);
      const [user] = await db.insert(usersTable).values({ username: "test-offline-" + randomUUID(), password: "not-a-real-hash",
        name: "Synthetic visitor", role: "نماینده فروش", organizationId: org!.id }).returning();
      userIds.push(user!.id);
      await db.insert(userOrganizationsTable).values({ userId:user!.id, organizationId:org!.id, role:"rep", approvedAt:new Date() });
      const [customer] = await db.insert(customersTable).values({ code:"TEST-OFFLINE-"+randomUUID(), name:"Synthetic customer",
        phone:"0000000000", organizationId:org!.id }).returning();
      customerIds.push(customer!.id);
      const token = tokenFor(user!,org!.id);
      const body = { clientActionId:action,customerId:customer!.id,expectedUserId:user!.id,expectedOrganizationId:org!.id };
      const submit = () => request(app).post("/api/visits/offline-start").set("Authorization", "Bearer "+token).send(body);
      const start = Date.now();
      const [a,b] = await Promise.all([submit(),submit()]);
      expect([a.status,b.status].sort()).toEqual([200,201]);
      expect(a.body.serverId).toBe(b.body.serverId);
      expect([a.body.replayed,b.body.replayed].sort()).toEqual([false,true]);
      const id = a.body.serverId;
      expect(a.body).toMatchObject({ clientActionId:action, customerId:customer!.id, userId:user!.id, organizationId:org!.id, status:"IN_PROGRESS",deleted:false });
      const rows = () => db.select().from(visitsTable).where(eq(visitsTable.organizationId,org!.id));
      const audits = () => db.select().from(auditLogsTable).where(and(eq(auditLogsTable.organizationId,org!.id),eq(auditLogsTable.action,"CHECK_IN")));
      let saved = await rows();
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ id,clientActionId:action,notes:null,latitude:null,longitude:null,status:"IN_PROGRESS" });
      expect(saved[0]!.checkIn.getTime()).toBeGreaterThanOrEqual(start);
      expect(await audits()).toHaveLength(1);
      // Ordinary subsequent visit note/status can change without changing the action.
      const completed = await request(app).patch("/api/visits/"+id).set("Authorization","Bearer "+token)
        .send({status:"COMPLETED",result:"NO_ORDER",notes:"SYNTHETIC"});
      expect(completed.status).toBe(200);
      expect(completed.body).not.toHaveProperty("clientActionId");
      const replay = await submit();
      expect(replay.status).toBe(200);
      expect(replay.body).toMatchObject({serverId:id,replayed:true,status:"COMPLETED"});
      expect(await audits()).toHaveLength(1);
      expect(await rows()).toHaveLength(1);
      // Soft-deleted fixture history stays correlated, not recreated.
      await db.update(visitsTable).set({deletedAt:new Date()}).where(eq(visitsTable.id,id));
      const historical = await submit();
      expect(historical.status).toBe(200);
      expect(historical.body).toMatchObject({serverId:id,replayed:true,deleted:true});
      expect(await rows()).toHaveLength(1);
      expect(await audits()).toHaveLength(1);
      // Legacy online start is unchanged and has no action identity.
      const online = await request(app).post("/api/visits").set("Authorization","Bearer "+token).send({customerId:customer!.id});
      expect(online.status).toBe(201);
      expect(online.body).not.toHaveProperty("clientActionId");
      saved=await rows();
      expect(saved).toHaveLength(2);
      expect(saved.find(x=>x.id===online.body.id)?.clientActionId).toBeNull();
    } finally {
      // Only exact fixture identities. Capture partial writes even after failed assertions.
      for(const oid of orgIds) {
        const audit=await db.select({id:auditLogsTable.id}).from(auditLogsTable).where(eq(auditLogsTable.organizationId,oid));
        for(const row of audit)await db.delete(auditLogsTable).where(eq(auditLogsTable.id,row.id));
        const visits=await db.select({id:visitsTable.id}).from(visitsTable).where(eq(visitsTable.organizationId,oid));
        await cleanup({visitIds:visits.map(v=>v.id)});
      }
      await cleanup({customerIds,userIds,organizationIds:orgIds});
    }
  });
});
