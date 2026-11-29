import { Hono } from "hono";
import { z } from "zod";
import {
  archiveCategory,
  categoryKindSchema,
  createCategory,
  createCategorySchema,
  deleteCategory,
  listCategories,
  updateCategory,
  updateCategorySchema,
  uuidSchema,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

const archiveBodySchema = z.object({
  archived: z.boolean().optional(),
});

export function createCategoryRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const rawKind = c.req.query("kind");
    const kind = rawKind ? categoryKindSchema.parse(rawKind) : undefined;
    const includeArchived = c.req.query("includeArchived") === "true";

    const data = await withUserContext(db, userId, (tx) =>
      listCategories(tx, { kind, includeArchived }),
    );
    return c.json({ data });
  });

  app.post("/", async (c) => {
    const userId = c.get("userId");
    const body = createCategorySchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      createCategory(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.patch("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const body = updateCategorySchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      updateCategory(tx, id, body),
    );
    return c.json({ data });
  });

  app.post("/:id/archive", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const raw = await c.req.json().catch(() => ({}));
    const body = archiveBodySchema.parse(raw);
    const data = await withUserContext(db, userId, (tx) =>
      archiveCategory(tx, id, body.archived ?? true),
    );
    return c.json({ data });
  });

  app.delete("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) =>
      deleteCategory(tx, id),
    );
    return c.json({ data });
  });

  return app;
}
