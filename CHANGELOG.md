# Changelog

All notable changes to Envel are documented in this file. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and entries follow
[Conventional Commits](https://www.conventionalcommits.org/). Version sections
are maintained by release-please.

## [Unreleased]

### Features

#### Scheduled payments — a plan layer with explicit, idempotent posting (#33, #36)

- Added `scheduled_payments` and `scheduled_payment_occurrences` (migration
  `0002_scheduled_payments.sql`): recurring/one-off bills and income reminders
  that never touch account balances, RTA, or envelope `available` until posted.
- Anchor-based recurrence (`none`, `weekly`, `monthly`, `yearly`) with
  month-end clamping and no drift, including leap-year `Feb 29` anchors.
- Explicit, idempotent `post_scheduled_payment` / `skip_scheduled_occurrence`:
  one transaction per due date, enforced by `FOR UPDATE` plan locks and unique
  `(scheduled_payment_id, due_date)` / `transaction_id` constraints.
- Underfunded expense postings are allowed and return
  `warning: "envelope_underfunded"` with the resulting envelope balance; no
  automatic rebalancing.
- `get_upcoming_scheduled_payments` projects upcoming/overdue items on read
  and defaults its window to the user's `monthStartDay` cycle end.
- Deleting a transaction that came from a scheduled occurrence re-opens that
  occurrence and rewinds the next due date.
- REST `/api/v1/scheduled-payments` plus seven MCP tools; `get_workspace`
  totals are unchanged by scheduled amounts.
- Archived plans cannot be posted and are excluded from upcoming lists.

#### Goals — pre-envelope wishlist with one-way conversion (#34, #37)

- Added `goals` (migration `0003_goals.sql`): named targets with optional date,
  notes, status (`idea`, `planned`, `achieved`, `archived`) and sort order.
  Goals hold no money and never enter RTA, envelope totals, or the ZBB sum.
- `convert_goal_to_envelope` creates one envelope in the `Savings` group
  (auto-created if missing), copying name, target amount, notes and target date
  (`save_by_date` when dated, otherwise `save_total`) — with `assigned = 0` and
  collision-safe `Name (2)` suffixes.
- Conversion is idempotent: a second call returns the same envelope; if the
  envelope was deleted, conversion fails instead of creating a duplicate.
- `get_goal_progress` derives converted-goal progress from the envelope's
  cumulative available balance; plain goals report no progress.
- Added nullable `envelopes.notes`, wired through schemas, services, DTOs,
  REST and MCP.
- REST `/api/v1/goals` plus six MCP tools; `get_workspace` exposes a separate
  `goals` array while budget totals stay identical.

#### MCP code mode — `search` + `execute` over a typed Envel client (#35, #38)

- Added `packages/codemode` with a 54-path typed registry, ranked `search`, and
  an `execute` runner. Each script runs inside one `withUserContext` database
  transaction; an uncaught throw rolls everything back, and script-level
  `try/catch` may intentionally commit partial work.
- `execute` returns `{ ok, result, ops, logs, warnings, zbb }`, supports
  `dryRun` (writes then rolls back), caps the op log at 200 entries and the
  result at 256 KB, and audits the ZBB invariant after mutating scripts.
- Sandboxed child process: app-role `DATABASE_URL` only (owner URL rejected),
  curated null-prototype `node:vm` context without `process`, `require`,
  `fetch`, `Buffer`, timers or dynamic import, Node `--permission` read-only
  filesystem, 128 MB heap, and a 5 s default / 10 s maximum wall clock.
- `MCP_MODE=code | tools | both` (default `both`). `code` exposes only
  `search`/`execute`; `tools` keeps the existing flat tools; `both` exposes
  both surfaces during rollout.
- TypeScript is type-stripped in-request with `module.stripTypeScriptTypes`;
  validation happens per call through zod schemas.
- Code-mode tool schemas measure ~403 tokens, well under the 1.5k budget.

### Security

- Code-mode scripts never receive the database owner role; tenant isolation is
  enforced by PostgreSQL RLS through `envel_app`. `node:vm` is
  defense-in-depth, not the tenant boundary, and network access is restricted
  by the curated client rather than the Node permission model. See ADR 0006.

### Documentation

- Added `docs/adr/0006-mcp-code-mode.md`.
- Updated `docs/database.md` for scheduled payments, goals and `envelopes.notes`.
- Updated `docs/architecture.md` for the goals-outside-budget invariant and the
  MCP `search`/`execute` surface.
- Added the scheduled-payments and goals invariants to the contributor guide.

### Upgrade notes

- Apply the new migrations before starting the API: `pnpm db:migrate`.
- `MCP_MODE` defaults to `both`, so existing MCP clients keep their flat tools.
  Set `MCP_MODE=code` to expose only `search` and `execute`.
- No breaking changes to existing REST routes or flat MCP tool names.
