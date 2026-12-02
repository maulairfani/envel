# 0003. Single-Schema Multi-Tenancy with PostgreSQL RLS

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Envel supports multiple users in a self-hosted deployment. Relying solely on application-level `WHERE user_id = ?` filters risks accidental cross-tenant data leaks if a query omits the filter.

## Decision

All domain tables live in a single PostgreSQL 19 schema with Row-Level Security (RLS) enabled. Application queries run under the non-superuser `envel_app` runtime role inside `withUserContext(db, userId, ...)`, which sets the transaction-local `app.current_user_id` setting for RLS policies.

Better Auth tables use the `auth_` prefix (`auth_users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, `auth_oauth_*`) and are managed by Better Auth.

## Consequences

- Tenant isolation is enforced by PostgreSQL itself, not just application code.
- Migrations and schema management use the `DATABASE_OWNER_URL` owner role, while runtime traffic uses `envel_app`.
- Every domain query must execute inside `withUserContext(db, userId, ...)`.
