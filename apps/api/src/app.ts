import { Hono } from "hono";
import { cors } from "hono/cors";
import type { Db } from "@envel/db";
import type { Auth } from "./auth.js";
import type { Env } from "./env.js";
import { mountMcpRoutes } from "./mcp/route.js";
import type { AppEnv } from "./middleware/auth.js";
import { errorHandler } from "./middleware/error.js";
import { createV1Router } from "./routes/v1/index.js";
import { APP_VERSION } from "./version.js";

export function createApp(db: Db, auth: Auth, env: Env) {
  const app = new Hono<AppEnv>();
  const allowedOrigins = env.WEB_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.onError(errorHandler);

  app.use(
    "/api/*",
    cors({
      origin: allowedOrigins,
      credentials: true,
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
    }),
  );

  app.get("/health", (c) => c.json({ status: "ok", version: APP_VERSION }));

  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  mountMcpRoutes(app, db, auth, env);

  app.route("/api/v1", createV1Router(db, auth));

  return app;
}
