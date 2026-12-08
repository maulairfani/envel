import { z } from "zod";

export interface CodeModeToolDefinition {
  name: string;
  description: string;
  inputShape: z.ZodRawShape;
}

export const SEARCH_TOOL_DEFINITION = {
  name: "search",
  description:
    "Search the envel code-mode registry. Returns ranked methods with path, signature, params, description, mutates, and example. Omit query to get the full compact index.",
  inputShape: {
    query: z
      .string()
      .optional()
      .describe("Words to match, e.g. 'create expense' or 'budget assign'"),
    kind: z
      .string()
      .optional()
      .describe(
        "Filter: 'read', 'write', or a namespace such as 'transactions'",
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe("Max results for a non-empty query (default 10)"),
  },
} satisfies CodeModeToolDefinition;

export const EXECUTE_TOOL_DEFINITION = {
  name: "execute",
  description:
    "Run a short TypeScript script in an isolated sandbox. Call envel.<namespace>.<method>(args) — use search to discover methods. The whole script runs in one transaction; an uncaught error rolls everything back. Pass dryRun to roll back after computing the result. Returns { ok, result, ops, logs, warnings, zbb, dryRun }.",
  inputShape: {
    code: z
      .string()
      .min(1)
      .describe(
        'TypeScript statements; top-level await and return are supported, e.g. "return await envel.accounts.list()"',
      ),
    dryRun: z
      .boolean()
      .optional()
      .describe("Execute and report, then roll back all writes"),
    timeoutMs: z
      .number()
      .int()
      .min(100)
      .max(10_000)
      .optional()
      .describe("Wall-clock timeout (default 5000ms, max 10000ms)"),
  },
} satisfies CodeModeToolDefinition;

export const CODE_MODE_TOOL_DEFINITIONS: CodeModeToolDefinition[] = [
  SEARCH_TOOL_DEFINITION,
  EXECUTE_TOOL_DEFINITION,
];
