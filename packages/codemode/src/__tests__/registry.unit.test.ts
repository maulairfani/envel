import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  MUTATING_OPERATIONS,
  PUBLIC_OPERATIONS,
  registry,
  registryByPath,
} from "../registry.js";

describe("code-mode registry", () => {
  it("matches PUBLIC_OPERATIONS exactly, with no duplicates", () => {
    const paths = registry.map((entry) => entry.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect([...paths].sort()).toEqual([...PUBLIC_OPERATIONS].sort());
    expect(registryByPath.size).toBe(PUBLIC_OPERATIONS.length);
  });

  it("provides complete metadata for every entry", () => {
    for (const entry of registry) {
      expect(entry.path).toMatch(/^[a-z][A-Za-z]*\.[a-zA-Z]+$/);
      expect(entry.namespace).toBe(entry.path.split(".")[0]);
      expect(entry.description.length).toBeGreaterThan(10);
      expect(entry.signature.startsWith(entry.path)).toBe(true);
      expect(entry.inputSchema).toBeInstanceOf(z.ZodType);
      expect(entry.example).toContain(`envel.${entry.namespace}.`);
      expect(typeof entry.handler).toBe("function");
    }
  });

  it("marks exactly the write operations as mutating", () => {
    for (const entry of registry) {
      expect(entry.mutates, entry.path).toBe(
        MUTATING_OPERATIONS.has(entry.path),
      );
    }
    expect(
      registry.filter((entry) => entry.mutates).map((entry) => entry.path),
    ).toHaveLength(MUTATING_OPERATIONS.size);
  });

  it("covers every REST operation added in #33 and #34", () => {
    // Guardrails for the operations that matter most to parity: the flat MCP
    // tools and the #33/#34 REST routes all have a registry path below.
    const required = [
      "workspace.get",
      "accounts.create",
      "categories.create",
      "envelopeGroups.create",
      "envelopes.create",
      "budget.assign",
      "transactions.recordExpense",
      "transactions.recordIncome",
      "transactions.recordTransfer",
      "analytics.byCategory",
      "settings.update",
      "scheduled.create",
      "scheduled.post",
      "scheduled.skip",
      "goals.create",
      "goals.convert",
      "goals.progress",
    ];
    for (const path of required) {
      expect(registryByPath.has(path), path).toBe(true);
    }
  });
});
