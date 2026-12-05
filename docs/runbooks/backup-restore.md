# PostgreSQL Backup & Restore Runbook

This runbook covers automated backups, encryption, off-host sync, quarterly restore drills, and pre-migration safety checks for Envel's PostgreSQL 19 deployment (`docker-compose.yml`).

## Architecture Reference

- **Container:** `envel-postgres` (`postgres:19-alpine`)
- **Persistent Volume:** `envel_pg_data` mounted at `/var/lib/postgresql`
- **Database:** `envel`
- **Roles:**
  - `envel_owner` — Schema owner used for migrations and backups (`DATABASE_OWNER_URL`)
  - `envel_app` — Non-superuser runtime role (`NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`) used by the API and invariant verifier (`DATABASE_URL`), bootstrapped via `packages/db/docker/init-roles.sql`

---

## 1. Automated Daily Backups

Use `pg_dump --format=custom` (`-Fc`) so backups are compressed, support selective/parallel restore with `pg_restore`, and preserve schema + data atomically.

### Via Docker Compose

```sh
BACKUP_DIR="/var/backups/envel"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

docker compose exec -T postgres \
  pg_dump -U envel_owner -d envel --format=custom --no-owner --no-acl \
  > "${BACKUP_DIR}/envel-${TIMESTAMP}.dump"
```

### Direct via `DATABASE_OWNER_URL`

```sh
BACKUP_DIR="/var/backups/envel"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

pg_dump "$DATABASE_OWNER_URL" --format=custom --no-owner --no-acl \
  --file="${BACKUP_DIR}/envel-${TIMESTAMP}.dump"
```

### Optional Encryption (`age` or `gpg`) & Off-Host Sync

Encrypt backups before syncing off-host:

```sh
# Using age (recommended)
age -r "$AGE_PUBLIC_KEY" -o "${BACKUP_DIR}/envel-${TIMESTAMP}.dump.age" "${BACKUP_DIR}/envel-${TIMESTAMP}.dump"
rm -f "${BACKUP_DIR}/envel-${TIMESTAMP}.dump"

# Or using gpg (symmetric or recipient key)
gpg --batch --yes --encrypt --recipient "$GPG_RECIPIENT" \
  --output "${BACKUP_DIR}/envel-${TIMESTAMP}.dump.gpg" \
  "${BACKUP_DIR}/envel-${TIMESTAMP}.dump"
rm -f "${BACKUP_DIR}/envel-${TIMESTAMP}.dump"
```

Sync encrypted dumps to off-host object storage or a remote backup host (e.g. `rclone copy`, `aws s3 cp`, or `rsync`), and retain local backups for at least 7–14 days.

---

## 2. Scheduling (Cron / Systemd Timer)

### Cron Example (`/etc/cron.d/envel-backup`)

Run daily at 02:15 UTC:

```cron
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

15 2 * * * root cd /opt/envel && docker compose exec -T postgres pg_dump -U envel_owner -d envel --format=custom --no-owner --no-acl > /var/backups/envel/envel-$(date -u +\%Y\%m\%dT\%H\%M\%SZ).dump 2>> /var/log/envel-backup.log
```

### Systemd Timer Example

`/etc/systemd/system/envel-backup.service`:

```ini
[Unit]
Description=Envel PostgreSQL Daily Backup
After=docker.service

[Service]
Type=oneshot
WorkingDirectory=/opt/envel
ExecStart=/bin/bash -c 'mkdir -p /var/backups/envel && docker compose exec -T postgres pg_dump -U envel_owner -d envel --format=custom --no-owner --no-acl > /var/backups/envel/envel-$(date -u +%%Y%%m%%dT%%H%%M%%SZ).dump'
```

`/etc/systemd/system/envel-backup.timer`:

```ini
[Unit]
Description=Run Envel PostgreSQL Backup Daily

[Timer]
OnCalendar=*-*-* 02:15:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
```

Enable with:

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now envel-backup.timer
```

---

## 3. Quarterly 5-Minute Restore Drill

Verify backup integrity every quarter by restoring into a throwaway database and running the ZBB invariant CLI verifier.

1. **Create a throwaway database:**

   ```sh
   docker compose exec -T postgres createdb -U envel_owner envel_restore_drill
   ```

2. **Bootstrap `envel_app` role and privileges:**

   ```sh
   docker compose exec -T postgres psql -U envel_owner -d envel_restore_drill \
     < packages/db/docker/init-roles.sql
   ```

3. **Restore the latest dump:**

   ```sh
   LATEST_DUMP="$(ls -t /var/backups/envel/envel-*.dump | head -n 1)"
   docker compose exec -T postgres pg_restore \
     -U envel_owner -d envel_restore_drill --no-owner --no-acl \
     < "$LATEST_DUMP"
   ```

4. **Run the ZBB invariant verifier against the restored database:**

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

---

## 4. Pre-Upgrade / Pre-Migration Checklist

Before running `pnpm db:migrate` or upgrading PostgreSQL:

- [ ] **Take a fresh backup** using Section 1 and verify the `.dump` file is non-empty.
- [ ] **Verify forward-only migrations:** Drizzle migrations in `packages/db/drizzle` are strictly forward-only. **Never edit an already-applied migration file** — always generate a new migration.
- [ ] **Check pending migrations** in staging or a throwaway DB before applying to production.
- [ ] **Run `pnpm --filter @envel/core verify:invariants`** after migrations complete to confirm `SUM(Account Balances) == RTA + SUM(Envelope Available)` holds for all users.
