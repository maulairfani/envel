# 0005. Vite + React 19 + TanStack Web Client

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Envel needed a fast, type-safe web dashboard (`apps/web`) that consumes `/api/v1` and Better Auth without duplicating server-side rendering infrastructure or coupling tightly to backend internals.

## Decision

`apps/web` is built as a client-side SPA using:

- **React 19** and **Vite** for fast local development and static production builds.
- **TanStack Router** for type-safe client routing and **TanStack Query** for server state management.
- **Tailwind CSS v4** and Radix UI primitives for styling and accessible components.
- **`@envel/contracts`** for shared Zod schemas and API types.

## Consequences

- Clean separation between the Hono API/MCP server and the static web bundle.
- End-to-end type safety via `@envel/contracts` without importing server-only database code into the browser.
- Simple build and preview workflow (`pnpm dev:web`, `pnpm build:web`).
