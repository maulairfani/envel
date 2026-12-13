import { Hono } from "hono";
import { z } from "zod";
import {
  adjustAccountBalance,
  adjustAccountBalanceSchema,
  archiveAccount,
  createAccount,
  createAccountSchema,
  deleteAccount,
  listAccounts,
  updateAccount,
  updateAccountSchema,
  uuidSchema,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

const archiveBodySchema = z.object({
  archived: z.boolean().optional(),
});

export function createAccountRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const includeArchived = c.req.query("includeArchived") === "true";
    const data = await withUserContext(db, userId, (tx) =>
      listAccounts(tx, { includeArchived }),
    );
    return c.json({ data });
  });

  app.post("/", async (c) => {
    const userId = c.get("userId");
    const body = createAccountSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      createAccount(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.patch("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const body = updateAccountSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      updateAccount(tx, id, body),
    );
    return c.json({ data });
  });

  app.post("/:id/adjust-balance", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const body = adjustAccountBalanceSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      adjustAccountBalance(tx, userId, id, body),
    );
    return c.json({ data });
  });

  app.post("/:id/archive", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const raw = await c.req.json().catch(() => ({}));
    const body = archiveBodySchema.parse(raw);
    const data = await withUserContext(db, userId, (tx) =>
      archiveAccount(tx, id, body.archived ?? true),
    );
    return c.json({ data });
  });

  app.delete("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) =>
      deleteAccount(tx, id),
    );
    return c.json({ data });
  });

  return app;
}
