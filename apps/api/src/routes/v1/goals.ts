import { Hono } from "hono";
import {
  archiveGoal,
  convertGoalSchema,
  convertGoalToEnvelope,
  createGoal,
  createGoalSchema,
  getGoalById,
  getGoalProgress,
  goalStatusSchema,
  listGoals,
  updateGoal,
  updateGoalSchema,
  uuidSchema,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

export function createGoalRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const rawStatus = c.req.query("status");
    const status =
      rawStatus !== undefined && rawStatus !== ""
        ? goalStatusSchema.parse(rawStatus)
        : undefined;
    const includeArchived = c.req.query("includeArchived") === "true";
    const data = await withUserContext(db, userId, (tx) =>
      listGoals(tx, { status, includeArchived }),
    );
    return c.json({ data });
  });

  app.post("/", async (c) => {
    const userId = c.get("userId");
    const body = createGoalSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      createGoal(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.get("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) => getGoalById(tx, id));
    return c.json({ data });
  });

  app.patch("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const body = updateGoalSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      updateGoal(tx, id, body),
    );
    return c.json({ data });
  });

  app.post("/:id/archive", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) => archiveGoal(tx, id));
    return c.json({ data });
  });

  app.post("/:id/convert", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const raw = await c.req.json().catch(() => ({}));
    const body = convertGoalSchema.parse(raw);
    const data = await withUserContext(db, userId, (tx) =>
      convertGoalToEnvelope(tx, userId, id, body),
    );
    return c.json({ data }, data.created ? 201 : 200);
  });

  app.get("/:id/progress", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) =>
      getGoalProgress(tx, id),
    );
    return c.json({ data });
  });

  return app;
}
