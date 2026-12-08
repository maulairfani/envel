import type { DbTx } from "@envel/db";
import type { z } from "zod";

/** Execution context handed to every registry handler. */
export interface RegistryContext {
  tx: DbTx;
  userId: string;
}

export type RegistryHandler = (
  ctx: RegistryContext,
  input: never,
) => Promise<unknown>;

/**
 * One callable method in the `envel` client. The registry is the single
 * source of truth for both `search` and `execute`.
 */
export interface RegistryEntry {
  path: string;
  namespace: string;
  description: string;
  signature: string;
  inputSchema: z.ZodTypeAny;
  handler: RegistryHandler;
  mutates: boolean;
  example: string;
}

export interface OpLogEntry {
  method: string;
  args: unknown;
  result?: unknown;
  ok: boolean;
  error?: string;
  durationMs: number;
}

export interface ExecutionError {
  code: string;
  message: string;
  details?: unknown;
}

export interface ZbbSummary {
  balanced: boolean;
  discrepancy: number;
}

export interface ExecuteCodeResult {
  ok: boolean;
  result?: unknown;
  ops: OpLogEntry[];
  logs: string[];
  warnings: string[];
  zbb?: ZbbSummary;
  dryRun: boolean;
  durationMs: number;
  error?: ExecutionError;
}

export interface ExecuteCodeOptions {
  /** App-role connection string. The owner URL is rejected. */
  databaseUrl: string;
  userId: string;
  code: string;
  dryRun?: boolean;
  timeoutMs?: number;
  memoryLimitMb?: number;
}

export interface SearchEntry {
  path: string;
  namespace: string;
  signature: string;
  description: string;
  example: string;
  mutates: boolean;
  params: Record<string, string>;
}

export interface SearchResult {
  query: string;
  total: number;
  entries: SearchEntry[];
}
