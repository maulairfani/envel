# 0006. MCP Code Mode (`search` + `execute`)

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

The flat MCP tool surface exposes one tool per operation. It works, but every new domain operation grows the tool schema payload, and multi-step budget workflows need several round trips (read workspace → create category → assign → record expense) with no shared transaction. An assistant also has no way to discover methods it was not told about.

Code mode keeps the flat tools during rollout and adds two tools — `search` and `execute` — backed by a typed `envel` client registry. `execute` runs a short TypeScript script that can call several registry methods inside **one** `withUserContext` database transaction.

## Decision

- **Mode flag.** `MCP_MODE=code | tools | both` (default `both`). `tools` registers the 31 existing flat tools unchanged; `code` registers only `search` + `execute`; `both` registers all 33. Existing clients keep working; flat tools are not removed.
- **Registry is the single source of truth.** `packages/codemode` exports registry entries `{ path, namespace, description, signature, inputSchema (zod), handler(ctx, input), mutates, example }`. Handlers call `@envel/core` services directly inside the caller's transaction — no HTTP hop and no second write path. `PUBLIC_OPERATIONS` is an explicit parity list so tests catch missing or accidental operations.
- **Atomic execution.** One `withUserContext(db, userId, tx => ...)` per script. Any uncaught throw rolls back everything. A script-level `try/catch` may intentionally continue and commit partial work.
- **Sandbox process.** The script runs in a separate, short-lived child process, never in the API event loop. The child receives only the non-superuser `DATABASE_URL`; its environment is exactly `{ DATABASE_URL }` and owner credentials are rejected before spawn. The script executes in a fresh `node:vm` context whose only non-intrinsic globals are `envel` and a captured `console`. TypeScript is stripped syntactically with `module.stripTypeScriptTypes`; there is no type checking in the request path.
- **Realm hygiene.** The context uses a null-prototype global so `globalThis.constructor` is not the host `Object`, code generation from strings is disabled, and host functions only cross the boundary as closures that exchange JSON primitives. There is no `process`, `require`, `fetch`, `Buffer`, `net`, `fs`, timer, or dynamic-import callback.
- **Process limits.** `--permission` restricts read-only filesystem access to the runner, node_modules, and the workspace package directories, and denies filesystem writes, child processes, workers, and addons. `--max-old-space-size=128` bounds the heap. The parent kills the child on wall-clock timeout (default 5000 ms, max 10000 ms); killing mid-transaction drops the connection and PostgreSQL rolls the transaction back.
- **Bounded output.** The op log is capped at 200 ops and truncates each call's args/result preview; console output is capped at 200 lines / 8 KB; a method result is capped at 1 MB; the script return value is the only full value and is capped at 256 KB.
- **ZBB audit.** After any mutating script, `getZbbInvariantAudit` runs in the same transaction and returns `zbb: { balanced, discrepancy }`. A non-zero discrepancy adds a warning but never silently rolls back.
- **Dry run.** `dryRun: true` performs the writes, computes the result and ZBB, then rolls back through a transaction sentinel and returns `{ ok, result, ops, logs, warnings, zbb, dryRun: true }`.
- **Search.** `search({ query, kind?, limit? })` ranks exact path > prefix > path substring > namespace > description > signature, returns compact entries (`path`, `signature`, `description`, `example`, `mutates`, `params`), and returns the full compact index for an empty query. Default limit 10, max 50; the two tool schemas stay under ~1.5k tokens instead of embedding the API surface.
- **Errors.** Registry/core errors surface as `{ ok: false, error: { code, message, details? } }` with the op log. Scripts can catch thrown `EnvelError` values and read `.code` / `.details`. Zod errors map to `VALIDATION_ERROR`; `DomainError` keeps `NOT_FOUND`, `CONFLICT`, etc.
- **Runtime selection.** In dev/test the parent bundles the runner with esbuild (a dev dependency) because `tsx` requires worker threads that the permission model denies and Node's native type stripping does not rewrite the repo's `.js` import specifiers. In production `node dist` uses the compiled runner with plain Node and the compiled package dists; no build step is required for `pnpm test`.

## Sandbox boundary (honest assessment)

`node:vm` is **not** a hardened security boundary. The isolation layers are: a separate OS process, the Node permission model restricting fs writes/children/workers/addons, a curated realm with no host handles, and an app-role DB connection scoped by RLS. Two limits are explicit:

- **Network is not gated by the Node permission model.** The script has no `fetch`/`net` handle because none is exposed, but a V8/vm escape would run with the child's process capabilities. The owner URL is never present, so the worst case is the caller's own app-role session; PostgreSQL RLS still scopes every domain query to `app.user_id`.
- **Denial of service is bounded per invocation**, not globally: wall-clock timeout plus a 128 MB heap cap. A slow script occupies a child process until the parent kills it.

Any future change that passes host objects (including host functions or promises) into the vm realm, or that enables code generation strings, must be treated as removing the boundary.

## Consequences

- Existing flat MCP clients are unaffected; new clients can discover the API with one `search({})` call and run multi-step work atomically.
- Each `execute` pays child-process spawn overhead (and, in dev/test only, a one-time esbuild bundle per process).
- Scripts are stateful only within one request transaction; there is no cross-request script state.
- The registry must be kept in sync with REST/MCP skills; the `PUBLIC_OPERATIONS` parity test is the guardrail.
