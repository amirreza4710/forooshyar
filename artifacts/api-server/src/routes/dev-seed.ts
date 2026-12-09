import { Router } from "express";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, usersTable, organizationsTable, userOrganizationsTable } from "@workspace/db";
import { DEFAULT_ORG_NAME } from "../lib/organizations";

const router = Router();
const role = "مدیر عامل";

router.post("/dev/seed-admin", async (req, res): Promise<void> => {
  if (process.env.NODE_ENV === "production") {
    res.sendStatus(404);
    return;
  }

  const expectedToken = process.env.SEED_TOKEN;
  if (!expectedToken) {
    res.sendStatus(404);
    return;
  }
  if (req.get("x-seed-token") !== expectedToken) {
    res.sendStatus(404);
    return;
  }

  const username = process.env.SEED_ADMIN_USERNAME;
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!username || !password) {
    res.status(500).json({ error: "Missing seed admin configuration" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const [existing] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.username, username));

  const [user] = existing
    ? await db
        .update(usersTable)
        .set({ password: passwordHash, role, deletedAt: null })
        .where(eq(usersTable.id, existing.id))
        .returning()
    : await db
        .insert(usersTable)
        .values({ username, password: passwordHash, name: username, role })
        .returning();

  // مدیر سیدشده بدون عضویت تاییدشده نمی‌تواند به روت‌های مستأجر برسد
  // (توکنش orgId ندارد)؛ پس او را مدیر تاییدشده سازمان پیش‌فرض می‌کنیم.
  try {
    const [org] = await db
      .select()
      .from(organizationsTable)
      .where(eq(organizationsTable.name, DEFAULT_ORG_NAME));
    const defaultOrg = org
      ? org
      : (
          await db
            .insert(organizationsTable)
            .values({ name: DEFAULT_ORG_NAME })
            .returning()
        )[0]!;
    await db
      .update(usersTable)
      .set({ organizationId: defaultOrg.id })
      .where(eq(usersTable.id, user.id));
    const [membership] = await db
      .select()
      .from(userOrganizationsTable)
      .where(eq(userOrganizationsTable.userId, user.id));
    if (!membership) {
      await db.insert(userOrganizationsTable).values({
        userId: user.id,
        organizationId: defaultOrg.id,
        role: "manager",
        approvedBy: user.id,
        approvedAt: new Date(),
      });
    }
  } catch {
    // محیط mock بدون جدول سازمان‌ها: سید کاربر مهم‌تر از عضویت است
  }

  res.status(existing ? 200 : 201).json({ success: true, userId: user.id });
});

export default router;
