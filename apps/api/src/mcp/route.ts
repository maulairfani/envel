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
    const server = createEnvelMcpServer(db, userId, {
      mode: env.MCP_MODE,
      databaseUrl: env.DATABASE_URL,
    });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    await server.connect(transport);

    const response = await transport.handleRequest(c.req.raw);
    // The transport streams the JSON-RPC response. Closing the server inside a
    // `finally` aborts the stream before it is flushed (clients time out on
    // initialize), so tear down only once the body has been fully written.
    if (!response.body) {
      await server.close();
      return response;
    }
    const body = response.body.pipeThrough(
      new TransformStream({
        flush() {
          void server.close();
          void transport.close();
        },
      }),
    );
    return new Response(body, {
      status: response.status,
      headers: response.headers,
    });
  });
}
