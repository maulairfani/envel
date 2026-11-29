import type { ErrorHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import { DomainError } from "@envel/core";
import type { AppEnv } from "./auth.js";

function extractPgCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const record = err as { code?: unknown; cause?: unknown };
  if (typeof record.code === "string") return record.code;
  if (typeof record.cause === "object" && record.cause !== null) {
    const cause = record.cause as { code?: unknown };
    if (typeof cause.code === "string") return cause.code;
  }
  return undefined;
}

export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
  if (err instanceof DomainError) {
    return c.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      },
      err.status as ContentfulStatusCode,
    );
  }

  if (err instanceof ZodError) {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid request payload",
          details: err.flatten(),
        },
      },
      400,
    );
  }

  const pgCode = extractPgCode(err);
  if (pgCode === "23505") {
    return c.json(
      {
        error: {
          code: "CONFLICT",
          message: "Resource already exists",
        },
      },
      409,
    );
  }
  if (pgCode === "23503" || pgCode === "23514") {
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Database constraint violation",
        },
      },
      400,
    );
  }

  console.error("Unhandled API error:", err);
  return c.json(
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
      },
    },
    500,
  );
};
