import { Hono } from "hono";
import { z } from "zod";
import {
  archiveEnvelope,
  archiveEnvelopeGroup,
  createEnvelope,
  createEnvelopeGroup,
  createEnvelopeGroupSchema,
  createEnvelopeSchema,
  deleteEnvelope,
  deleteEnvelopeGroup,
  listEnvelopeGroups,
  listEnvelopes,
  updateEnvelope,
  updateEnvelopeGroup,
  updateEnvelopeGroupSchema,
  updateEnvelopeSchema,
  uuidSchema,
} from "@envel/core";
import { withUserContext, type Db } from "@envel/db";
import type { AppEnv } from "../../middleware/auth.js";

const archiveGroupBodySchema = z.object({
  archived: z.boolean().optional(),
});

const archiveEnvelopeBodySchema = z.object({
  archived: z.boolean().optional(),
  force: z.boolean().optional(),
});

export function createEnvelopeGroupRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const includeArchived = c.req.query("includeArchived") === "true";
    const data = await withUserContext(db, userId, (tx) =>
      listEnvelopeGroups(tx, { includeArchived }),
    );
    return c.json({ data });
  });

  app.post("/", async (c) => {
    const userId = c.get("userId");
    const body = createEnvelopeGroupSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      createEnvelopeGroup(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.patch("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const body = updateEnvelopeGroupSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      updateEnvelopeGroup(tx, id, body),
    );
    return c.json({ data });
  });

  app.post("/:id/archive", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const raw = await c.req.json().catch(() => ({}));
    const body = archiveGroupBodySchema.parse(raw);
    const data = await withUserContext(db, userId, (tx) =>
      archiveEnvelopeGroup(tx, id, body.archived ?? true),
    );
    return c.json({ data });
  });

  app.delete("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) =>
      deleteEnvelopeGroup(tx, id),
    );
    return c.json({ data });
  });

  return app;
}

export function createEnvelopeRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get("/", async (c) => {
    const userId = c.get("userId");
    const includeArchived = c.req.query("includeArchived") === "true";
    const data = await withUserContext(db, userId, (tx) =>
      listEnvelopes(tx, { includeArchived }),
    );
    return c.json({ data });
  });

  app.post("/", async (c) => {
    const userId = c.get("userId");
    const body = createEnvelopeSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      createEnvelope(tx, userId, body),
    );
    return c.json({ data }, 201);
  });

  app.patch("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const body = updateEnvelopeSchema.parse(await c.req.json());
    const data = await withUserContext(db, userId, (tx) =>
      updateEnvelope(tx, id, body),
    );
    return c.json({ data });
  });

  app.post("/:id/archive", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const raw = await c.req.json().catch(() => ({}));
    const body = archiveEnvelopeBodySchema.parse(raw);
    const data = await withUserContext(db, userId, (tx) =>
      archiveEnvelope(tx, id, {
        archived: body.archived ?? true,
        force: body.force ?? false,
      }),
    );
    return c.json({ data });
  });

  app.delete("/:id", async (c) => {
    const userId = c.get("userId");
    const id = uuidSchema.parse(c.req.param("id"));
    const data = await withUserContext(db, userId, (tx) =>
      deleteEnvelope(tx, id),
    );
    return c.json({ data });
  });

  return app;
}
