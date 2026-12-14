import type { MiddlewareHandler } from "hono";
import type { Auth } from "../auth.js";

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
