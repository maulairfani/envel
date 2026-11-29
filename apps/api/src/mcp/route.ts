import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  oAuthDiscoveryMetadata,
  oAuthProtectedResourceMetadata,
} from "better-auth/plugins";
import type { Hono } from "hono";
import type { Db } from "@envel/db";
import type { Auth } from "../auth.js";
import type { Env } from "../env.js";
import { requireMcpAuth, type AppEnv } from "../middleware/auth.js";
import { createEnvelMcpServer } from "./server.js";

export function mountMcpRoutes(
  app: Hono<AppEnv>,
  db: Db,
  auth: Auth,
  env: Env,
) {
  app.get("/.well-known/oauth-authorization-server", (c) =>
    oAuthDiscoveryMetadata(auth)(c.req.raw),
  );

  app.get("/.well-known/oauth-protected-resource", (c) =>
    oAuthProtectedResourceMetadata(auth)(c.req.raw),
  );

  app.all("/mcp", requireMcpAuth(auth, env), async (c) => {
    const userId = c.get("userId");
    const server = createEnvelMcpServer(db, userId);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    await server.connect(transport);
    try {
      return await transport.handleRequest(c.req.raw);
    } finally {
      await server.close();
    }
  });
}
