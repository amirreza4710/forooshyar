import { Router, type Request } from "express";
import { db, auditLogsTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { requireAuth, requireRole, type JwtPayload } from "../lib/auth";
import { requireOrg, type OrgRequest } from "../lib/org-scope";
import { SUPERVISOR_AND_ADMIN_ROLES } from "../lib/ledger";
import {
  ListAutomationLogsQueryParams,
  RunAutomationBody,
} from "@workspace/api-zod";
import {
  runAutomationWorkflows,
  type AutomationWorkflowId,
} from "../services/automation";

const router = Router();

router.post(
  "/automation/run",
  requireAuth,
  requireOrg,
  requireRole(...SUPERVISOR_AND_ADMIN_ROLES),
  async (req, res): Promise<void> => {
    const parsed = RunAutomationBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const user = (req as Request & { user: JwtPayload }).user;
    const orgId = (req as OrgRequest).orgId;
    const result = await runAutomationWorkflows({
      workflows: parsed.data.workflows as AutomationWorkflowId[] | undefined,
      inactivityHours: parsed.data.inactivityHours,
      reminderLookaheadHours: parsed.data.reminderLookaheadHours,
      actorUserId: user.id,
      actorName: user.name,
      ipAddress: req.ip || null,
      orgId,
    });

    res.status(200).json(result);
  },
);

router.get(
  "/automation/logs",
  requireAuth,
  requireRole(...SUPERVISOR_AND_ADMIN_ROLES),
  async (req, res): Promise<void> => {
    const parsed = ListAutomationLogsQueryParams.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const limit = Math.max(1, Math.min(100, parsed.data.limit ?? 20));
    const logs = await db
      .select()
      .from(auditLogsTable)
      .where(eq(auditLogsTable.entity, "automation"))
      .orderBy(desc(auditLogsTable.createdAt))
      .limit(limit);

    res.json(
      logs.map((l) => ({
        id: l.id,
        userId: l.userId,
        actorName: l.actorName,
        action: l.action,
        entity: l.entity,
        entityId: l.entityId,
        details: l.details,
        ipAddress: l.ipAddress,
        createdAt: l.createdAt.toISOString(),
      })),
    );
  },
);

export default router;
