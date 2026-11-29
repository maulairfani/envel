import { Hono } from "hono";
import {
  assignToEnvelope,
  assignToEnvelopeSchema,
  deleteAllocation,
  listAllocations,
  listAllocationsFilterSchema,
  moveBetweenEnvelopes,
  moveBetweenEnvelopesSchema,
  uuidSchema,
  withdrawToRta,
  withdrawToRtaSchema,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

export function createAllocationRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const filter = listAllocationsFilterSchema.parse({
      period: c.req.query("period") || undefined,
      envelopeId: c.req.query("envelopeId") || undefined,
    });
    const data = await withUserContext(db, userId, (tx) =>
      listAllocations(tx, filter),
    );
    return c.json({ data });
  });

  app.post("/assign", async (c) => {
    const userId = c.get("userId");
    const body = assignToEnvelopeSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      assignToEnvelope(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.post("/move", async (c) => {
    const userId = c.get("userId");
    const body = moveBetweenEnvelopesSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      moveBetweenEnvelopes(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.post("/withdraw", async (c) => {
    const userId = c.get("userId");
    const body = withdrawToRtaSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      withdrawToRta(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.delete("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) =>
      deleteAllocation(tx, id),
    );
    return c.json({ data });
  });

  return app;
}
