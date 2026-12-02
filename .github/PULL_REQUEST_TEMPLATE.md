## Summary

<!-- Describe what this PR changes and why. -->

Closes #

## Envel Checklist

- [ ] 3-axis decoupling (`Account × Category × Envelope`) intact (no links between `categories` and `envelopes`)
- [ ] ZBB invariant preserved (`SUM(Account Balances) == RTA + SUM(Envelope Available)`)
- [ ] `withUserContext(db, userId, ...)` RLS used for all domain queries
- [ ] Forward-only migrations only (if `packages/db` was touched)
- [ ] `AGENTS.md`, `docs/`, or `docs/adr/` updated (if architectural)
- [ ] `pnpm check && pnpm typecheck && pnpm build:web && pnpm test` verified
