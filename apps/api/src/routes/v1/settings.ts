import { Hono } from "hono";
import {
  getUserSettings,
  updateUserSettings,
  updateUserSettingsSchema,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

export function createSettingsRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const data = await withUserContext(db, userId, (tx) => getUserSettings(tx));
    return c.json({ data });
  });

  app.patch("/", async (c) => {
    const userId = c.get("userId");
    const body = updateUserSettingsSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      updateUserSettings(tx, body),
    );
    return c.json({ data });
  });

  return app;
}
