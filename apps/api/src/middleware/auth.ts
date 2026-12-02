import type { MiddlewareHandler } from "hono";
import type { Auth } from "../auth.js";
import type { Env } from "../env.js";

export type AppEnv = {
  Variables: {
    userId: string;
  };
};

export function requireSessionAuth(auth: Auth): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const session = await auth.api.getSession({
      headers: c.req.raw.headers,
    });

    if (!session?.user?.id) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required",
          },
        },
        401,
      );
    }

    c.set("userId", session.user.id);
    await next();
  };
}

export function requireMcpAuth(
  auth: Auth,
  env: Env,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const mcpSession = await auth.api.getMcpSession({
      headers: c.req.raw.headers,
    });

    if (!mcpSession?.userId) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "MCP OAuth authentication required",
          },
        },
        401,
        {
          "WWW-Authenticate": `Bearer resource_metadata="${env.BETTER_AUTH_URL}/.well-known/oauth-protected-resource"`,
        },
      );
    }

    c.set("userId", mcpSession.userId);
    await next();
  };
}
