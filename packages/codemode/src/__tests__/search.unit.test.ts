import { describe, expect, it } from "vitest";
import { PUBLIC_OPERATIONS } from "../registry.js";
import { searchRegistry } from "../search.js";

describe("code-mode search", () => {
  it("ranks an exact path first", () => {
    const result = searchRegistry({ query: "settings.update" });
    expect(result.entries[0]?.path).toBe("settings.update");
  });

  it("finds a method from natural words", () => {
    const result = searchRegistry({ query: "record expense" });
    expect(result.entries.map((entry) => entry.path)).toContain(
      "transactions.recordExpense",
    );
    expect(result.entries[0]?.path).toBe("transactions.recordExpense");
  });

  it("finds budget operations by namespace and verb", () => {
    const result = searchRegistry({ query: "assign budget" });
    expect(result.entries[0]?.path).toBe("budget.assign");
  });

  it("returns the full compact index for an empty query", () => {
    const result = searchRegistry({});
    expect(result.entries).toHaveLength(PUBLIC_OPERATIONS.length);
    expect(
      result.entries.every(
        (entry) =>
          typeof entry.signature === "string" &&
          typeof entry.description === "string" &&
          typeof entry.example === "string" &&
          typeof entry.mutates === "boolean" &&
          typeof entry.params === "object",
      ),
    ).toBe(true);
    expect(
      result.entries.find((entry) => entry.path === "budget.assign"),
    ).toMatchObject({
      params: {
        period: "string",
        toEnvelopeId: "string",
        amount: "number",
      },
    });
  });

  it("applies the default and maximum limits to non-empty queries", () => {
    expect(searchRegistry({ query: "e" }).entries).toHaveLength(10);
    expect(searchRegistry({ query: "e", limit: 3 }).entries).toHaveLength(3);
    expect(searchRegistry({ query: "e", limit: 500 }).entries).toHaveLength(50);
  });

  it("filters by read/write kind and namespace", () => {
    const writes = searchRegistry({
      query: "create",
      kind: "write",
      limit: 50,
    });
    expect(writes.entries.length).toBeGreaterThan(0);
    expect(writes.entries.every((entry) => entry.mutates)).toBe(true);

    const reads = searchRegistry({ query: "list", kind: "read", limit: 50 });
    expect(reads.entries.every((entry) => !entry.mutates)).toBe(true);

    const goals = searchRegistry({ query: "list", kind: "goals", limit: 50 });
    expect(goals.entries.length).toBeGreaterThan(0);
    expect(goals.entries.every((entry) => entry.namespace === "goals")).toBe(
      true,
    );
  });

  it("returns no entries for an unknown query", () => {
    expect(searchRegistry({ query: "quantum flux capacitor" }).entries).toEqual(
      [],
    );
  });
});
