# PostgreSQL Backup & Restore Runbook

Lightweight local backups for Envel's PostgreSQL 19 deployment (`docker-compose.yml`). Backups are `pg_dump --format=custom` dumps written to disk with automatic retention pruning; no extra containers or long-running services are required.

## Architecture Reference

- **Container:** `envel-postgres` (`postgres:19-alpine`)
- **Database:** `envel`
- **Roles:**
  - `envel_owner` — Schema owner used for migrations and backups (`DATABASE_OWNER_URL`)
  - `envel_app` — Non-superuser runtime role (`NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`) used by the API and invariant verifier (`DATABASE_URL`), bootstrapped via `packages/db/docker/init-roles.sql`

## 1. Run a Backup

```sh
make backup
```

This runs `scripts/backup.sh`, which:

1. Dumps the database with `pg_dump --format=custom --no-owner --no-acl`.
2. Writes to a temporary file and atomically renames it to `envel-<UTC timestamp>.dump`.
3. Fails if the dump is empty or the dump command fails.
4. Deletes `envel-*.dump` files older than the retention window.

The script uses `DATABASE_OWNER_URL` when set; otherwise it dumps through the running `postgres` service with `docker compose exec -T`.

### Configuration

| Variable                | Default       | Purpose                                                   |
| ----------------------- | ------------- | --------------------------------------------------------- |
| `BACKUP_DIR`            | `./backups`   | Output directory, relative to the current working directory |
| `BACKUP_RETENTION_DAYS` | `14`          | Delete `envel-*.dump` files older than this many days       |
| `POSTGRES_USER`         | `envel_owner` | Role used when dumping through `docker compose`           |
| `POSTGRES_DB`           | `envel`       | Database used when dumping through `docker compose`       |

Example:

```sh
BACKUP_DIR=/var/backups/envel BACKUP_RETENTION_DAYS=30 make backup
```

Each run logs a single line with the dump filename and size, for example:

```text
backup ok: ./backups/envel-20261205T030000Z.dump (184320 bytes)
```

`backups/` and `*.dump` are already ignored by `.gitignore`.

## 2. Schedule Daily Backups (03:00 AM)

Add one host cron line (for example via `crontab -e` or `/etc/cron.d/envel-backup`):

```cron
0 3 * * * cd /path/to/envel && make backup >> /var/log/envel-backup.log 2>&1
```

Cron runs with a minimal `PATH`; if `make`, `docker`, or `pg_dump` are not found, set an explicit `PATH` at the top of the crontab or use `/etc/cron.d/envel-backup`:

```cron
SHELL=/bin/sh
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

0 3 * * * root cd /path/to/envel && make backup >> /var/log/envel-backup.log 2>&1
```

Prefer off-host copies of the dumps if the data matters beyond the local disk.

## 3. Restore

Restore into a throwaway database first (drill or verification), then swap it in when satisfied.

1. **Create the target database:**

   ```sh
   docker compose exec -T postgres createdb -U envel_owner envel_restore_drill
   ```

2. **Bootstrap the `envel_app` role and privileges:**

   ```sh
   docker compose exec -T postgres psql -U envel_owner -d envel_restore_drill \
     < packages/db/docker/init-roles.sql
   ```

3. **Restore the latest dump:**

   ```sh
   LATEST_DUMP="$(ls -t ./backups/envel-*.dump | head -n 1)"
   docker compose exec -T postgres pg_restore \
     -U envel_owner -d envel_restore_drill --no-owner --no-acl \
     < "$LATEST_DUMP"
   ```

   Or restore a specific file:

   ```sh
   docker compose exec -T postgres pg_restore \
     -U envel_owner -d envel_restore_drill --no-owner --no-acl \
     < ./backups/envel-20261205T030000Z.dump
   ```

4. **Verify the ZBB invariant against the restored database:**

   ```sh
   DATABASE_OWNER_URL="postgresql://envel_owner:envel_owner_dev_password@localhost:5432/envel_restore_drill" \
   DATABASE_URL="postgresql://envel_app:envel_app_dev_password@localhost:5432/envel_restore_drill" \
   pnpm --filter @envel/core verify:invariants
   ```

   Confirm exit code `0` and `isBalanced: true` for every user.

5. **Clean up the throwaway database:**

   ```sh
   docker compose exec -T postgres dropdb -U envel_owner envel_restore_drill
   ```

To replace the live database, restore into a fresh database as above, stop the API, rename databases, and restart the API with the matching `DATABASE_URL`.

## 4. Pre-Upgrade / Pre-Migration Checklist

Before running `pnpm db:migrate` or upgrading PostgreSQL:

- [ ] Take a fresh backup with `make backup` and confirm the log line reports a non-zero dump.
- [ ] Verify forward-only migrations: Drizzle migrations in `packages/db/drizzle` are strictly forward-only. **Never edit an already-applied migration file** — always generate a new migration.
- [ ] Check pending migrations in staging or a throwaway DB before applying them to production.
- [ ] Run `pnpm --filter @envel/core verify:invariants` after migrations complete to confirm `SUM(Account Balances) == RTA + SUM(Envelope Available)` holds for all users.
