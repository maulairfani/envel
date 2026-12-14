import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CODE_MODE_ERROR_CODES, EnvelError } from "./errors.js";
import type { ExecuteCodeOptions, ExecuteCodeResult } from "./types.js";

export const RESULT_MARKER = "__ENVEL_MCP_RESULT__";
export const DEFAULT_TIMEOUT_MS = 5000;
export const MAX_TIMEOUT_MS = 10_000;
export const DEFAULT_MEMORY_LIMIT_MB = 128;
const MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
const OWNER_USERNAMES = new Set(["envel_owner", "postgres"]);

let bundledRunner: Promise<string> | undefined;

export function clampTimeoutMs(timeoutMs: number | undefined): number {
  if (timeoutMs === undefined || !Number.isFinite(timeoutMs)) {
    return DEFAULT_TIMEOUT_MS;
  }
  return Math.min(Math.max(Math.trunc(timeoutMs), 100), MAX_TIMEOUT_MS);
}

export function clampMemoryLimitMb(memoryLimitMb: number | undefined): number {
  if (memoryLimitMb === undefined || !Number.isFinite(memoryLimitMb)) {
    return DEFAULT_MEMORY_LIMIT_MB;
  }
  return Math.min(Math.max(Math.trunc(memoryLimitMb), 64), 512);
}

/**
 * The child must only ever receive the non-superuser app-role connection
 * string. Owner credentials would bypass RLS.
 */
export function assertAppDatabaseUrl(databaseUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new EnvelError(
      CODE_MODE_ERROR_CODES.configuration,
      "DATABASE_URL is not a valid connection string",
    );
  }
  if (OWNER_USERNAMES.has(parsed.username.toLowerCase())) {
    throw new EnvelError(
      CODE_MODE_ERROR_CODES.configuration,
      "Code mode requires the non-superuser envel_app connection string; refusing to start a sandbox with owner credentials",
    );
  }
  if (
    process.env.DATABASE_OWNER_URL &&
    databaseUrl === process.env.DATABASE_OWNER_URL
  ) {
    throw new EnvelError(
      CODE_MODE_ERROR_CODES.configuration,
      "Code mode requires the non-superuser envel_app connection string; refusing to reuse DATABASE_OWNER_URL",
    );
  }
}

/** Fresh environment for the child: only the app-role URL crosses over. */
export function buildSandboxEnv(databaseUrl: string): NodeJS.ProcessEnv {
  return { DATABASE_URL: databaseUrl };
}

function repoRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
}

async function buildRunnerBundle(entry: string): Promise<string> {
  const { build } = await import("esbuild");
  const directory = await mkdtemp(join(tmpdir(), "envel-codemode-"));
  const outfile = join(directory, "runner.cjs");
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: "cjs",
    platform: "node",
    target: "node22",
    conditions: ["development", "import", "node"],
    logLevel: "silent",
    sourcemap: false,
  });
  return outfile;
}

function getBundledRunner(): Promise<string> {
  if (!bundledRunner) {
    const sourceEntry = fileURLToPath(new URL("./runner.ts", import.meta.url));
    bundledRunner = buildRunnerBundle(sourceEntry).catch((error: unknown) => {
      bundledRunner = undefined;
      throw new EnvelError(
        CODE_MODE_ERROR_CODES.configuration,
        `Failed to bundle the code-mode runner: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  }
  return bundledRunner;
}

async function resolveRunner(): Promise<{
  runnerPath: string;
  readPaths: string[];
}> {
  const compiledEntry = fileURLToPath(new URL("./runner.js", import.meta.url));
  const isSource = import.meta.url.endsWith(".ts");

  if (!isSource && existsSync(compiledEntry)) {
    const root = repoRoot();
    return {
      runnerPath: compiledEntry,
      readPaths: [
        compiledEntry,
        join(root, "node_modules"),
        join(root, "packages"),
      ],
    };
  }

  const bundle = await getBundledRunner();
  return { runnerPath: bundle, readPaths: [bundle] };
}

function databaseHost(databaseUrl: string): string {
  return new URL(databaseUrl).hostname;
}

function buildSandboxArgs(
  runnerPath: string,
  readPaths: string[],
  memoryLimitMb: number,
  databaseUrl: string,
): string[] {
  const args = [
    "--permission",
    ...readPaths.map((path) => `--allow-fs-read=${path}`),
  ];
  // Node 26 enforces --permission for networking, which blocks the runner's
  // DNS lookup and connection to PostgreSQL unless the host is allowed.
  // Older Node versions do not know the flag at all.
  if (process.allowedNodeEnvironmentFlags.has("--allow-net")) {
    args.push(`--allow-net=${databaseHost(databaseUrl)}`);
  }
  args.push(`--max-old-space-size=${memoryLimitMb}`, runnerPath);
  return args;
}

function extractResult(stdout: string): ExecuteCodeResult | undefined {
  const markerIndex = stdout.lastIndexOf(RESULT_MARKER);
  if (markerIndex === -1) {
    return undefined;
  }
  const rest = stdout.slice(markerIndex + RESULT_MARKER.length);
  const newlineIndex = rest.indexOf("\n");
  const json = newlineIndex === -1 ? rest : rest.slice(0, newlineIndex);
  try {
    return JSON.parse(json) as ExecuteCodeResult;
  } catch {
    return undefined;
  }
}

function sanitizedStderr(stderr: string): string {
  return stderr.trim().slice(0, 500);
}

/**
 * Executes a script in a separate, short-lived child process. The child runs
 * inside one `withUserContext` transaction; killing it mid-flight drops the
 * connection and PostgreSQL rolls the transaction back.
 */
export async function executeCode(
  options: ExecuteCodeOptions,
): Promise<ExecuteCodeResult> {
  assertAppDatabaseUrl(options.databaseUrl);
  const timeoutMs = clampTimeoutMs(options.timeoutMs);
  const memoryLimitMb = clampMemoryLimitMb(options.memoryLimitMb);
  const { runnerPath, readPaths } = await resolveRunner();

  const payload = {
    userId: options.userId,
    code: options.code,
    dryRun: options.dryRun === true,
    timeoutMs,
  };

  return new Promise<ExecuteCodeResult>((resolveResult) => {
    const child = spawn(
      process.execPath,
      buildSandboxArgs(
        runnerPath,
        readPaths,
        memoryLimitMb,
        options.databaseUrl,
      ),
      {
        env: buildSandboxEnv(options.databaseUrl),
        stdio: ["pipe", "pipe", "pipe"],
      },
    );

    let stdout = "";
    let stderr = "";
    let stdoutBytes = 0;
    let timedOut = false;
    let settled = false;

    const settle = (result: ExecuteCodeResult) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(killTimer);
      resolveResult(result);
    };

    const killTimer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs + 500);

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdoutBytes += Buffer.byteLength(chunk);
      if (stdoutBytes <= MAX_OUTPUT_BYTES) {
        stdout += chunk;
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      if (stderr.length < 16_384) {
        stderr += chunk;
      }
    });

    child.on("error", (error) => {
      settle({
        ok: false,
        ops: [],
        logs: [],
        warnings: [],
        dryRun: payload.dryRun,
        durationMs: 0,
        error: {
          code: CODE_MODE_ERROR_CODES.sandboxCrash,
          message: `Failed to start the code-mode sandbox: ${error.message}`,
        },
      });
    });

    child.on("close", (code, signal) => {
      const parsed = extractResult(stdout);
      if (parsed) {
        settle(parsed);
        return;
      }

      const heapFailure =
        stderr.includes("heap out of memory") ||
        stderr.includes("Reached heap limit") ||
        code === 134;
      if (heapFailure) {
        settle({
          ok: false,
          ops: [],
          logs: [],
          warnings: [],
          dryRun: payload.dryRun,
          durationMs: 0,
          error: {
            code: CODE_MODE_ERROR_CODES.outOfMemory,
            message: `Script exceeded the ${memoryLimitMb}MB memory limit`,
          },
        });
        return;
      }

      if (timedOut) {
        settle({
          ok: false,
          ops: [],
          logs: [],
          warnings: [],
          dryRun: payload.dryRun,
          durationMs: timeoutMs,
          error: {
            code: CODE_MODE_ERROR_CODES.timeout,
            message: `Script exceeded the ${timeoutMs}ms time limit`,
          },
        });
        return;
      }

      settle({
        ok: false,
        ops: [],
        logs: [],
        warnings: [],
        dryRun: payload.dryRun,
        durationMs: 0,
        error: {
          code: CODE_MODE_ERROR_CODES.sandboxCrash,
          message: `Code-mode sandbox exited unexpectedly (code ${String(
            code,
          )}, signal ${String(signal)})${stderr ? `: ${sanitizedStderr(stderr)}` : ""}`,
        },
      });
    });

    child.stdin.on("error", () => {
      // The child can exit before stdin is flushed; close handling reports it.
    });
    child.stdin.end(JSON.stringify(payload));
  });
}
