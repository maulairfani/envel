import { Hono } from "hono";
import {
  getWorkspace,
  getUserSettings,
  normalizePeriod,
  resolveCurrentPeriod,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

export function createWorkspaceRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const rawPeriod = c.req.query("period");

    const data = await withUserContext(db, userId, async (tx) => {
      const settings = await getUserSettings(tx);
      const period = rawPeriod
        ? normalizePeriod(rawPeriod)
        : resolveCurrentPeriod(settings.monthStartDay);

      return getWorkspace(tx, period, {
        monthStartDay: settings.monthStartDay,
      });
    });
    return c.json({ data });
  });

  return app;
}
