# 0004. Modular Monolith with Hono, REST, and MCP

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Envel needs to serve both traditional HTTP clients (the web dashboard) and AI assistants (via Model Context Protocol) without duplicating business logic or introducing microservice network overhead.

## Decision

`apps/api` is a single Hono process that exposes:

- **REST API** (`/api/v1`) for the web dashboard and external clients.
- **MCP Server** (`/mcp`) using `@modelcontextprotocol/sdk` Streamable HTTP transport.
- **Better Auth** (`/api/auth` + `/.well-known`) for session cookies and MCP OAuth 2.1 (PKCE + DCR).

Both REST routes and MCP tools are thin adapters over `packages/core` and `packages/contracts`.

## Consequences

- Zero inter-service HTTP hops; one TypeScript runtime and one PostgreSQL connection pool.
- Domain rules, ZBB calculations, and Zod validations are defined once in `packages/core` and `@envel/contracts`.
- Deployment is a single container (`apps/api/Dockerfile`).
