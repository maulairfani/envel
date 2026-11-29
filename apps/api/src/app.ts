import { Hono } from "hono";
import type { Db } from "@envel/db";
import type { Auth } from "./auth.js";
import type { Env } from "./env.js";
import { mountMcpRoutes } from "./mcp/route.js";
import type { AppEnv } from "./middleware/auth.js";
import { errorHandler } from "./middleware/error.js";
import { createV1Router } from "./routes/v1/index.js";

export function createApp(db: Db, auth: Auth, env: Env) {
  const app = new Hono<AppEnv>();

  app.onError(errorHandler);

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  mountMcpRoutes(app, db, auth, env);

  app.route("/api/v1", createV1Router(db, auth));

  return app;
}
