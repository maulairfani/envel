import { createDb, withUserContext } from "@envel/db";
import { getZbbInvariantAudit } from "@envel/core";
import { CODE_MODE_ERROR_CODES, toExecutionError } from "./errors.js";
import { executeScript } from "./executor.js";
import type { ExecuteCodeResult } from "./types.js";

const RESULT_MARKER = "__ENVEL_MCP_RESULT__";

interface RunnerInput {
  userId: string;
  code: string;
  dryRun?: boolean;
  timeoutMs?: number;
}

class RollbackSignal {
  readonly payload: ExecuteCodeResult;

  constructor(payload: ExecuteCodeResult) {
    this.payload = payload;
  }
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks).toString("utf8");
}

let settled = false;

function finish(payload: ExecuteCodeResult): void {
  if (settled) {
    return;
  }
  settled = true;
  process.stdout.write(`${RESULT_MARKER}${JSON.stringify(payload)}\n`, () =>
    process.exit(0),
  );
}

function failure(
  code: string,
  message: string,
  extras: Partial<ExecuteCodeResult> = {},
): ExecuteCodeResult {
  return {
    ok: false,
    ops: [],
    logs: [],
    warnings: [],
    dryRun: false,
    durationMs: 0,
    error: { code, message },
    ...extras,
  };
}

async function main(): Promise<void> {
  const started = Date.now();
  const rawInput = await readStdin();

  let input: RunnerInput;
  try {
    input = JSON.parse(rawInput) as RunnerInput;
  } catch {
    finish(
      failure(
        CODE_MODE_ERROR_CODES.internal,
        "Malformed sandbox input payload",
      ),
    );
    return;
  }

  const dryRun = input.dryRun === true;
  const timeoutMs = Math.min(Math.max(input.timeoutMs ?? 5000, 100), 10_000);
  if (typeof input.userId !== "string" || typeof input.code !== "string") {
    finish(
      failure(
        CODE_MODE_ERROR_CODES.invalidArgs,
        "Sandbox payload requires string userId and code",
        { dryRun },
      ),
    );
    return;
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    finish(
      failure(
        CODE_MODE_ERROR_CODES.configuration,
        "DATABASE_URL is not available to the sandbox runner",
        { dryRun },
      ),
    );
    return;
  }

  const timeout = setTimeout(() => {
    finish(
      failure(
        CODE_MODE_ERROR_CODES.timeout,
        `Script exceeded the ${timeoutMs}ms time limit`,
        { dryRun, durationMs: Date.now() - started },
      ),
    );
  }, timeoutMs);

  const db = createDb(databaseUrl);
  try {
    let payload: ExecuteCodeResult;
    try {
      payload = await withUserContext(db, input.userId, async (tx) => {
        const outcome = await executeScript({
          tx,
          userId: input.userId,
          code: input.code,
          timeoutMs,
        });

        const warnings = [...outcome.warnings];
        let zbb: ExecuteCodeResult["zbb"];
        if (outcome.mutated) {
          const audit = await getZbbInvariantAudit(tx);
          zbb = { balanced: audit.isBalanced, discrepancy: audit.discrepancy };
          if (!audit.isBalanced) {
            warnings.push(
              `zbb_invariant_violated: discrepancy ${audit.discrepancy}`,
            );
          }
        }

        const executed: ExecuteCodeResult = {
          ok: outcome.outcome === "ok",
          result: outcome.result,
          ops: outcome.ops,
          logs: outcome.logs,
          warnings,
          zbb,
          dryRun,
          durationMs: Date.now() - started,
        };
        if (outcome.error) {
          executed.error = outcome.error;
        }

        // Uncaught script errors and dry-runs roll the whole transaction back.
        if (outcome.outcome !== "ok" || dryRun) {
          throw new RollbackSignal(executed);
        }
        return executed;
      });
    } catch (error) {
      if (error instanceof RollbackSignal) {
        payload = {
          ...error.payload,
          dryRun,
          durationMs: Date.now() - started,
        };
      } else {
        const executionError = toExecutionError(error);
        payload = failure(executionError.code, executionError.message, {
          dryRun,
          durationMs: Date.now() - started,
          error: executionError,
        });
      }
    }

    clearTimeout(timeout);
    finish(payload);
  } finally {
    clearTimeout(timeout);
    await db.$client.end().catch(() => {});
  }
}

void main().catch((error) => {
  finish(
    failure(
      CODE_MODE_ERROR_CODES.internal,
      error instanceof Error ? error.message : String(error),
    ),
  );
});
