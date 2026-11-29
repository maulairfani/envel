import { Hono } from "hono";
import { getWorkspace, normalizePeriod } from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

function currentMonthPeriod(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

export function createWorkspaceRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const rawPeriod = c.req.query("period");
    const period = rawPeriod
      ? normalizePeriod(rawPeriod)
      : currentMonthPeriod();

    const data = await withUserContext(db, userId, (tx) =>
      getWorkspace(tx, period),
    );
    return c.json({ data });
  });

  return app;
}
