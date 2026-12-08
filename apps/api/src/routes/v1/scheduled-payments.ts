import { Hono } from "hono";
import { z } from "zod";
import {
  archiveScheduledPayment,
  createScheduledPayment,
  createScheduledPaymentSchema,
  getScheduledPaymentById,
  getUpcomingScheduledPayments,
  listScheduledPayments,
  postScheduledPayment,
  postScheduledPaymentSchema,
  skipScheduledOccurrence,
  skipScheduledOccurrenceSchema,
  updateScheduledPayment,
  updateScheduledPaymentSchema,
  uuidSchema,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

const archiveScheduledPaymentBodySchema = z.object({
  archived: z.boolean().optional(),
});

export function createScheduledPaymentRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/upcoming", async (c) => {
    const userId = c.get("userId");
    const rawWindowDays = c.req.query("windowDays");
    const windowDays =
      rawWindowDays !== undefined && rawWindowDays !== ""
        ? z.coerce.number().int().min(0).max(3650).parse(rawWindowDays)
        : undefined;

    const data = await withUserContext(db, userId, (tx) =>
      getUpcomingScheduledPayments(tx, { windowDays }),
    );
    return c.json({ data });
  });

  app.post("/post", async (c) => {
    const userId = c.get("userId");
    const body = postScheduledPaymentSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      postScheduledPayment(tx, userId, body),
    );
    return c.json({ data }, data.created ? 201 : 200);
  });

  app.post("/skip", async (c) => {
    const userId = c.get("userId");
    const body = skipScheduledOccurrenceSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      skipScheduledOccurrence(tx, userId, body),
    );
    return c.json({ data }, data.created ? 201 : 200);
  });

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const includeArchived = c.req.query("includeArchived") === "true";
    const data = await withUserContext(db, userId, (tx) =>
      listScheduledPayments(tx, { includeArchived }),
    );
    return c.json({ data });
  });

  app.post("/", async (c) => {
    const userId = c.get("userId");
    const body = createScheduledPaymentSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      createScheduledPayment(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.get("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) =>
      getScheduledPaymentById(tx, id),
    );
    return c.json({ data });
  });

  app.patch("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const body = updateScheduledPaymentSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      updateScheduledPayment(tx, id, body),
    );
    return c.json({ data });
  });

  app.post("/:id/archive", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const raw = await c.req.json().catch(() => ({}));
    const body = archiveScheduledPaymentBodySchema.parse(raw);
    const data = await withUserContext(db, userId, (tx) =>
      archiveScheduledPayment(tx, id, body.archived ?? true),
    );
    return c.json({ data });
  });

  return app;
}
