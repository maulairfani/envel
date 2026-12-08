import { ZodError } from "zod";
import { DomainError } from "@envel/core";
import type { ExecutionError } from "./types.js";

export const CODE_MODE_ERROR_CODES = {
  validation: "VALIDATION_ERROR",
  notFound: "NOT_FOUND",
  conflict: "CONFLICT",
  timeout: "TIMEOUT",
  outOfMemory: "OUT_OF_MEMORY",
  syntax: "SYNTAX_ERROR",
  scriptError: "SCRIPT_ERROR",
  sandboxCrash: "SANDBOX_CRASH",
  invalidArgs: "INVALID_ARGS",
  resultNotSerializable: "RESULT_NOT_SERIALIZABLE",
  resultTooLarge: "RESULT_TOO_LARGE",
  opLimitExceeded: "OP_LIMIT_EXCEEDED",
  configuration: "CONFIGURATION_ERROR",
  internal: "INTERNAL_ERROR",
} as const;

/**
 * Error surfaced to scripts through the sandbox. Raised by rejected method
 * calls so scripts can `try/catch` and inspect `.code` / `.details`.
 */
export class EnvelError extends Error {
  readonly code: string;
  readonly details?: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = "EnvelError";
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export function toExecutionError(error: unknown): ExecutionError {
  if (error instanceof EnvelError) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {}),
    };
  }
  if (error instanceof DomainError) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {}),
    };
  }
  if (error instanceof ZodError) {
    return {
      code: CODE_MODE_ERROR_CODES.validation,
      message: "Invalid method input",
      details: error.flatten(),
    };
  }
  if (isErrorLike(error)) {
    const code =
      typeof error.code === "string" && error.code.length > 0
        ? error.code
        : CODE_MODE_ERROR_CODES.scriptError;
    return {
      code,
      message: error.message,
      ...("details" in error && error.details !== undefined
        ? { details: error.details }
        : {}),
    };
  }
  return {
    code: CODE_MODE_ERROR_CODES.scriptError,
    message: String(error),
  };
}

function isErrorLike(
  value: unknown,
): value is { message: string; code?: unknown; details?: unknown } {
  return (
    typeof value === "object" &&
    value !== null &&
    "message" in value &&
    typeof (value as { message: unknown }).message === "string"
  );
}
