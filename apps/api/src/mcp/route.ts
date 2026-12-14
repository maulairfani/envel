import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { requireMcpAuth } from "@better-auth/mcp";
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import type { Hono } from "hono";
import type { Db } from "@envel/db";
import type { Auth } from "../auth.js";
import type { Env } from "../env.js";
import type { AppEnv } from "../middleware/auth.js";
import { createEnvelMcpServer } from "./server.js";

export function mountMcpRoutes(
  app: Hono<AppEnv>,
  db: Db,
  auth: Auth,
  env: Env,
) {
  const resource = new URL("/mcp", env.BETTER_AUTH_URL).toString();

  // Discovery must live at the origin root, while Better Auth is mounted at
  // /api/auth. The OAuth provider helper exports the authorization-server
  // metadata; the MCP plugin serves the protected-resource metadata through its
  // `onRequest` hook.
  app.get("/.well-known/oauth-authorization-server", (c) =>
    oauthProviderAuthServerMetadata(auth)(c.req.raw),
  );
  app.on(
    ["GET", "HEAD"],
    [
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/mcp",
    ],
    (c) => auth.handler(c.req.raw),
  );

  const mcpHandler = requireMcpAuth(
    auth,
    async (request, claims) => {
      const userId = typeof claims.sub === "string" ? claims.sub : undefined;
      if (!userId) {
        return new Response("Unauthorized", { status: 401 });
      }

      const server = createEnvelMcpServer(db, userId, {
        mode: env.MCP_MODE,
        databaseUrl: env.DATABASE_URL,
      });
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      await server.connect(transport);

      const response = await transport.handleRequest(request);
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
    },
    { resource },
  );

  app.post("/mcp", (c) => mcpHandler(c.req.raw));
}
