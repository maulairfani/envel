# Architecture Decision Records (ADRs)

This directory documents significant architectural decisions for Envel v2.

## Index

| ADR                                              | Title                                               | Status   |
| :----------------------------------------------- | :-------------------------------------------------- | :------- |
| [0001](0001-3-axis-decoupling.md)                | 3-Axis Decoupling (`Account × Category × Envelope`) | Accepted |
| [0002](0002-ledger-derived-zbb-pure-rollover.md) | Ledger-Derived ZBB & Pure Rollover                  | Accepted |
| [0003](0003-rls-multi-tenancy.md)                | Single-Schema Multi-Tenancy with PostgreSQL RLS     | Accepted |
| [0004](0004-modular-monolith-hono-mcp.md)        | Modular Monolith with Hono, REST, and MCP           | Accepted |
| [0005](0005-vite-tanstack-web-client.md)         | Vite + React 19 + TanStack Web Client               | Accepted |
| [0006](0006-mcp-code-mode.md)                    | MCP Code Mode (`search` + `execute`)                | Accepted |
| [0007](0007-rta-direct-balance-adjustments.md)   | RTA-Direct Balance Adjustments                      | Accepted |

## Template

```markdown
# NNNN. Title

- **Status:** Proposed | Accepted | Superseded
- **Date:** YYYY-MM-DD

## Context

What problem or constraint prompted this decision?

## Decision

What did we decide to do?

## Consequences

What are the trade-offs, benefits, and constraints?
```
