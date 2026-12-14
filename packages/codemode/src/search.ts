import { z } from "zod";
import { registry } from "./registry.js";
import type { RegistryEntry, SearchEntry, SearchResult } from "./types.js";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

function defOf(schema: z.ZodTypeAny): Record<string, unknown> {
  return schema._def as unknown as Record<string, unknown>;
}

/** Normalized kind from zod v4 (`def.type`) or v3 (`def.typeName`). */
function kindOf(def: Record<string, unknown>): string | undefined {
  if (typeof def.type === "string") {
    return def.type;
  }
  if (typeof def.typeName === "string" && def.typeName.startsWith("Zod")) {
    return def.typeName.slice(3).toLowerCase();
  }
  return undefined;
}

function unwrap(schema: z.ZodTypeAny): z.ZodTypeAny {
  let current = schema;
  for (;;) {
    const def = defOf(current);
    const kind = kindOf(def);
    if (kind === "effects" && def.schema instanceof z.ZodType) {
      current = def.schema;
      continue;
    }
    if (
      (kind === "optional" || kind === "nullable" || kind === "default") &&
      def.innerType instanceof z.ZodType
    ) {
      current = def.innerType;
      continue;
    }
    return current;
  }
}

/** Compact, human-readable type string for search results. */
export function zodTypeToString(schema: z.ZodTypeAny): string {
  const def = defOf(schema);
  switch (kindOf(def)) {
    case "string":
      return "string";
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "bigint":
      return "bigint";
    case "date":
      return "Date";
    case "literal": {
      const value = Array.isArray(def.values) ? def.values[0] : def.value;
      return JSON.stringify(value);
    }
    case "enum": {
      const values = Array.isArray(def.values)
        ? def.values
        : Object.values((def.entries as Record<string, unknown>) ?? {});
      return values.map((value) => `"${value}"`).join(" | ");
    }
    case "array": {
      const element = (def.element ?? def.type) as z.ZodTypeAny;
      return `${zodTypeToString(element)}[]`;
    }
    case "object": {
      const shape = (schema as z.ZodObject<z.ZodRawShape>).shape;
      const fields = Object.entries(shape).map(
        ([key, value]) =>
          `${key}${(value as z.ZodTypeAny).isOptional() ? "?" : ""}: ${zodTypeToString(value as z.ZodTypeAny)}`,
      );
      return `{ ${fields.join(", ")} }`;
    }
    case "optional":
    case "nullable":
    case "default":
      return zodTypeToString(
        (def.innerType as z.ZodTypeAny) ?? (def.schema as z.ZodTypeAny),
      );
    case "pipe":
      return zodTypeToString((def.in ?? def.out) as z.ZodTypeAny);
    case "effects":
      return zodTypeToString(def.schema as z.ZodTypeAny);
    case "union": {
      const options = (def.options as z.ZodTypeAny[] | undefined) ?? [];
      return options.map((option) => zodTypeToString(option)).join(" | ");
    }
    case "record":
      return "Record<string, unknown>";
    default:
      return "unknown";
  }
}

function paramsOf(entry: RegistryEntry): Record<string, string> {
  const base = unwrap(entry.inputSchema);
  if (!(base instanceof z.ZodObject)) {
    return { input: zodTypeToString(entry.inputSchema) };
  }
  const params: Record<string, string> = {};
  for (const [key, schema] of Object.entries(base.shape)) {
    const typed = schema as z.ZodTypeAny;
    params[`${key}${typed.isOptional() ? "?" : ""}`] = zodTypeToString(typed);
  }
  return params;
}

function toSearchEntry(entry: RegistryEntry): SearchEntry {
  return {
    path: entry.path,
    namespace: entry.namespace,
    signature: entry.signature,
    description: entry.description,
    example: entry.example,
    mutates: entry.mutates,
    params: paramsOf(entry),
  };
}

function wordsOf(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function matchesKind(entry: RegistryEntry, kind: string | undefined) {
  if (!kind) {
    return true;
  }
  if (kind === "read") {
    return !entry.mutates;
  }
  if (kind === "write") {
    return entry.mutates;
  }
  return entry.namespace === kind;
}

function scoreToken(entry: RegistryEntry, token: string): number {
  const path = entry.path.toLowerCase();
  const namespace = entry.namespace.toLowerCase();
  const description = entry.description.toLowerCase();
  const signature = entry.signature.toLowerCase();

  if (path === token) return 100;
  if (path.startsWith(token)) return 80;
  if (path.includes(token)) return 60;
  if (wordsOf(entry.path).includes(token)) return 55;
  if (namespace.includes(token)) return 40;
  if (wordsOf(entry.description).includes(token)) return 30;
  if (description.includes(token)) return 20;
  if (signature.includes(token)) return 10;
  return 0;
}

export interface SearchOptions {
  query?: string;
  kind?: string;
  limit?: number;
}

/**
 * Ranked registry search. Exact path > prefix > path substring > namespace >
 * description > signature. An empty query returns the full compact index.
 */
export function searchRegistry(options: SearchOptions = {}): SearchResult {
  const query = (options.query ?? "").trim();
  const kind = options.kind?.trim() || undefined;
  const filtered = registry.filter((entry) => matchesKind(entry, kind));

  if (query.length === 0) {
    const entries = filtered.map(toSearchEntry);
    return { query, total: entries.length, entries };
  }

  const tokens = wordsOf(query);
  const limit = Math.min(
    Math.max(options.limit ?? DEFAULT_LIMIT, 1),
    MAX_LIMIT,
  );

  const scored = filtered
    .map((entry) => {
      let score = 0;
      for (const token of tokens) {
        const tokenScore = scoreToken(entry, token);
        if (tokenScore === 0) {
          return null;
        }
        score += tokenScore;
      }
      if (entry.path.toLowerCase() === query.toLowerCase()) {
        score += 1000;
      }
      return { entry, score };
    })
    .filter(
      (item): item is { entry: RegistryEntry; score: number } => item !== null,
    )
    .sort(
      (a, b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path),
    );

  return {
    query,
    total: scored.length,
    entries: scored.slice(0, limit).map((item) => toSearchEntry(item.entry)),
  };
}
