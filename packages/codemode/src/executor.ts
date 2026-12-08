import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import type { DbTx } from "@envel/db";
import {
  CODE_MODE_ERROR_CODES,
  EnvelError,
  toExecutionError,
} from "./errors.js";
import { registry, registryNamespaces } from "./registry.js";
import type { ExecutionError, OpLogEntry, RegistryEntry } from "./types.js";

export const MAX_OPS = 200;
export const MAX_LOG_LINES = 200;
export const MAX_LOG_CHARS = 8 * 1024;
export const MAX_RESULT_BYTES = 256 * 1024;
const MAX_OP_ARGS_CHARS = 1024;
const MAX_OP_RESULT_CHARS = 2048;
const MAX_METHOD_RESULT_BYTES = 1024 * 1024;

export interface ScriptOutcome {
  outcome: "ok" | "error" | "timeout";
  result?: unknown;
  error?: ExecutionError;
  ops: OpLogEntry[];
  logs: string[];
  warnings: string[];
  mutated: boolean;
}

export interface ExecuteScriptOptions {
  tx: DbTx;
  userId: string;
  code: string;
  timeoutMs: number;
}

function safeJsonStringify(value: unknown): string | undefined {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}

function truncateJson(value: unknown, maxChars: number): unknown {
  const json = safeJsonStringify(value);
  if (json === undefined) {
    return String(value);
  }
  if (json.length <= maxChars) {
    return JSON.parse(json);
  }
  return `${json.slice(0, maxChars)}…[truncated ${json.length - maxChars} chars]`;
}

function errorText(error: ExecutionError): string {
  return error.details === undefined
    ? `${error.code}: ${error.message}`
    : `${error.code}: ${error.message} ${safeJsonStringify(error.details) ?? ""}`.trim();
}

const BOOTSTRAP_SOURCE = `
(function (dispatch, hostLog, pathsJson) {
  "use strict";
  const paths = JSON.parse(pathsJson);
  let nextId = 0;
  const pending = new Map();

  class EnvelError extends Error {
    constructor(code, message, details) {
      super(message);
      this.name = "EnvelError";
      this.code = code;
      if (details !== undefined) this.details = details;
    }
  }

  function safeStringify(value) {
    try { return JSON.stringify(value); } catch (error) { return undefined; }
  }

  function describe(value) {
    if (typeof value === "string") return value;
    if (value === undefined) return "undefined";
    if (typeof value === "function") return "[function]";
    const json = safeStringify(value);
    if (json !== undefined) return json;
    try { return String(value); } catch (error) { return "[unprintable]"; }
  }

  function formatLine(args) {
    return args.map(describe).join(" ");
  }

  const consoleObject = {};
  for (const level of ["log", "info", "warn", "error", "debug"]) {
    consoleObject[level] = (...args) => hostLog(level, formatLine(args));
  }

  function call(method, input) {
    const promise = new Promise((resolve, reject) => {
      let argsJson;
      try {
        argsJson = JSON.stringify(input === undefined ? null : input);
      } catch (error) {
        reject(new EnvelError("INVALID_ARGS", "Arguments must be JSON-serializable", { method }));
        return;
      }
      if (typeof argsJson !== "string") {
        reject(new EnvelError("INVALID_ARGS", "Arguments must be JSON-serializable", { method }));
        return;
      }
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      try {
        dispatch(id, method, argsJson);
      } catch (error) {
        pending.delete(id);
        reject(new EnvelError("INTERNAL_ERROR", "Sandbox dispatch failed", { method }));
      }
    });
    // Fire-and-forget calls still run; suppress the unhandled rejection that
    // would otherwise kill the child if the script ignores a failed method.
    promise.catch(() => {});
    return promise;
  }

  const envel = {};
  for (const path of paths) {
    const parts = path.split(".");
    const method = parts.pop();
    let target = envel;
    for (const part of parts) {
      if (!Object.prototype.hasOwnProperty.call(target, part)) target[part] = {};
      target = target[part];
    }
    target[method] = (input) => call(path, input);
  }

  globalThis.console = consoleObject;
  globalThis.envel = envel;
  globalThis.EnvelError = EnvelError;
  globalThis.__envelResolve = (id, payloadJson) => {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    let payload;
    try {
      payload = JSON.parse(payloadJson);
    } catch (error) {
      entry.reject(new EnvelError("INTERNAL_ERROR", "Invalid sandbox bridge payload"));
      return;
    }
    if (payload && payload.error) {
      entry.reject(new EnvelError(payload.error.code, payload.error.message, payload.error.details));
    } else {
      entry.resolve(payload ? payload.result : undefined);
    }
  };
  globalThis.__envelSerialize = (value) => {
    const json = safeStringify(value === undefined ? null : value);
    if (json === undefined) {
      throw new EnvelError(
        "RESULT_NOT_SERIALIZABLE",
        "The script return value is not JSON-serializable. Return plain objects, arrays, or primitives.",
      );
    }
    return json;
  };
  globalThis.__envelCertificate = 1;
})
`;

/**
 * Runs a user script inside a fresh `node:vm` realm. The realm exposes only
 * `envel`, a captured console, and standard JavaScript intrinsics. Host
 * functions never become reachable properties: they are captured in closures
 * and only primitives cross the boundary.
 */
export async function executeScript(
  options: ExecuteScriptOptions,
): Promise<ScriptOutcome> {
  const { tx, userId, timeoutMs } = options;
  const ops: OpLogEntry[] = [];
  const logs: string[] = [];
  const warnings: string[] = [];
  let logChars = 0;
  let logLimitReached = false;
  let mutated = false;
  let opLimitReached = false;
  let inFlight = 0;
  const drainWaiters: Array<() => void> = [];

  const drain = (): Promise<void> => {
    if (inFlight === 0) {
      return Promise.resolve();
    }
    return new Promise<void>((resolveDrain) => {
      drainWaiters.push(resolveDrain);
    });
  };

  const endCall = () => {
    inFlight -= 1;
    if (inFlight === 0) {
      for (const waiter of drainWaiters.splice(0)) {
        waiter();
      }
    }
  };

  const entries: Map<string, RegistryEntry> = new Map(
    registry.map((item) => [item.path, item]),
  );
  const paths = registryNamespaces.flatMap((namespace) =>
    registry
      .filter((item) => item.namespace === namespace)
      .map((item) => item.path),
  );

  const context = vm.createContext(
    // A null prototype keeps host Object/Function out of the realm; otherwise
    // `globalThis.constructor.constructor("return process")()` escapes the vm.
    Object.create(null),
    {
      name: "envel-codemode",
      codeGeneration: { strings: false, wasm: false },
    },
  ) as vm.Context & {
    __envelResolve?: (id: number, payloadJson: string) => void;
    __envelSerialize?: (value: unknown) => string;
  };

  const hostLog = (level: string, line: string) => {
    if (logLimitReached) {
      return;
    }
    const rendered = `[${level}] ${line}`;
    if (
      logs.length >= MAX_LOG_LINES ||
      logChars + rendered.length > MAX_LOG_CHARS
    ) {
      logLimitReached = true;
      warnings.push("log_limit_reached");
      return;
    }
    logs.push(rendered);
    logChars += rendered.length;
  };

  const resolveCall = (id: number, payload: unknown) => {
    context.__envelResolve?.(id, JSON.stringify(payload));
  };

  const handleCall = async (
    id: number,
    method: string,
    argsJson: string,
  ): Promise<void> => {
    const started = performance.now();
    if (opLimitReached || ops.length >= MAX_OPS) {
      if (!opLimitReached) {
        opLimitReached = true;
        warnings.push("op_limit_reached");
      }
      resolveCall(id, {
        error: toExecutionError(
          new EnvelError(
            CODE_MODE_ERROR_CODES.opLimitExceeded,
            `Script exceeded the ${MAX_OPS}-operation limit`,
            { limit: MAX_OPS },
          ),
        ),
      });
      return;
    }

    const entry = entries.get(method);
    if (!entry) {
      const error = new EnvelError(
        CODE_MODE_ERROR_CODES.notFound,
        `Unknown envel method "${method}". Call search() to discover paths.`,
        { method },
      );
      ops.push({
        method,
        args: null,
        ok: false,
        error: errorText(toExecutionError(error)),
        durationMs: 0,
      });
      resolveCall(id, { error: toExecutionError(error) });
      return;
    }

    let rawArgs: unknown;
    try {
      rawArgs = JSON.parse(argsJson);
    } catch {
      const error = new EnvelError(
        CODE_MODE_ERROR_CODES.invalidArgs,
        "Arguments must be JSON-serializable",
        { method },
      );
      ops.push({
        method,
        args: null,
        ok: false,
        error: errorText(toExecutionError(error)),
        durationMs: 0,
      });
      resolveCall(id, { error: toExecutionError(error) });
      return;
    }

    const loggedArgs = truncateJson(rawArgs, MAX_OP_ARGS_CHARS);
    const parsed = entry.inputSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      const error = new EnvelError(
        CODE_MODE_ERROR_CODES.validation,
        `Invalid arguments for ${method}`,
        parsed.error.flatten(),
      );
      ops.push({
        method,
        args: loggedArgs,
        ok: false,
        error: errorText(toExecutionError(error)),
        durationMs: Math.round(performance.now() - started),
      });
      resolveCall(id, { error: toExecutionError(error) });
      return;
    }

    try {
      const result = await entry.handler({ tx, userId }, parsed.data as never);
      const serialized = safeJsonStringify(result);
      if (serialized === undefined) {
        throw new EnvelError(
          CODE_MODE_ERROR_CODES.resultNotSerializable,
          `Result of ${method} is not JSON-serializable`,
          { method },
        );
      }
      if (serialized.length > MAX_METHOD_RESULT_BYTES) {
        throw new EnvelError(
          CODE_MODE_ERROR_CODES.resultTooLarge,
          `Result of ${method} is ${serialized.length} bytes; the method-result limit is ${MAX_METHOD_RESULT_BYTES}`,
          { method, bytes: serialized.length, limit: MAX_METHOD_RESULT_BYTES },
        );
      }
      const loggedResult = truncateJson(result, MAX_OP_RESULT_CHARS);
      ops.push({
        method,
        args: loggedArgs,
        result: loggedResult,
        ok: true,
        durationMs: Math.round(performance.now() - started),
      });
      if (entry.mutates) {
        mutated = true;
      }
      resolveCall(id, { result });
    } catch (error) {
      const executionError = toExecutionError(error);
      ops.push({
        method,
        args: loggedArgs,
        ok: false,
        error: errorText(executionError),
        durationMs: Math.round(performance.now() - started),
      });
      resolveCall(id, { error: executionError });
    }
  };

  const dispatch = (_id: number, method: string, argsJson: string) => {
    inFlight += 1;
    void handleCall(_id, method, argsJson).finally(endCall);
  };

  const bootstrap = new vm.Script(BOOTSTRAP_SOURCE, {
    filename: "envel-codemode-bootstrap.js",
  }).runInContext(context) as (
    dispatch: (id: number, method: string, argsJson: string) => void,
    hostLog: (level: string, line: string) => void,
    pathsJson: string,
  ) => void;

  bootstrap(dispatch, hostLog, JSON.stringify(paths));

  let stripped: string;
  try {
    stripped = stripTypeScriptTypes(`(async () => {\n${options.code}\n})()`, {
      mode: "strip",
    });
  } catch (error) {
    return {
      outcome: "error",
      error: {
        code: CODE_MODE_ERROR_CODES.syntax,
        message:
          error instanceof Error
            ? error.message
            : "Failed to strip TypeScript types",
      },
      ops,
      logs,
      warnings,
      mutated,
    };
  }

  let script: vm.Script;
  try {
    script = new vm.Script(stripped, {
      filename: "envel-script.ts",
    });
  } catch (error) {
    return {
      outcome: "error",
      error: {
        code: CODE_MODE_ERROR_CODES.syntax,
        message: error instanceof Error ? error.message : String(error),
      },
      ops,
      logs,
      warnings,
      mutated,
    };
  }

  let value: unknown;
  try {
    value = script.runInContext(context, {
      timeout: Math.max(timeoutMs, 1),
    });
    const resolved = await value;
    // A script may fire a call without awaiting it; let every host handler
    // finish before ZBB/commit so no write leaks past the transaction.
    await drain();
    const serialized = context.__envelSerialize?.(resolved);
    if (serialized === undefined) {
      throw new EnvelError(
        CODE_MODE_ERROR_CODES.resultNotSerializable,
        "The script return value is not JSON-serializable",
      );
    }
    if (serialized.length > MAX_RESULT_BYTES) {
      throw new EnvelError(
        CODE_MODE_ERROR_CODES.resultTooLarge,
        `The script result is ${serialized.length} bytes; the limit is ${MAX_RESULT_BYTES}`,
        { bytes: serialized.length, limit: MAX_RESULT_BYTES },
      );
    }
    return {
      outcome: "ok",
      result: JSON.parse(serialized),
      ops,
      logs,
      warnings,
      mutated,
    };
  } catch (error) {
    const isVmTimeout =
      error instanceof Error &&
      "code" in error &&
      (error as NodeJS.ErrnoException).code === "ERR_SCRIPT_EXECUTION_TIMEOUT";
    return {
      outcome: isVmTimeout ? "timeout" : "error",
      error: isVmTimeout
        ? {
            code: CODE_MODE_ERROR_CODES.timeout,
            message: `Script exceeded the ${timeoutMs}ms time limit`,
          }
        : toExecutionError(error),
      ops,
      logs,
      warnings,
      mutated,
    };
  }
}
