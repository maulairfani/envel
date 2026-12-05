#!/usr/bin/env sh
set -eu

# Lightweight local PostgreSQL backup for Envel.
# Prefers DATABASE_OWNER_URL when set; otherwise dumps through the running
# docker compose Postgres service.

BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
POSTGRES_USER="${POSTGRES_USER:-envel_owner}"
POSTGRES_DB="${POSTGRES_DB:-envel}"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="${BACKUP_DIR}/envel-${TIMESTAMP}.dump"
TMP_FILE="${BACKUP_FILE}.tmp"

cleanup() {
  rm -f "$TMP_FILE"
}
trap cleanup EXIT INT TERM

mkdir -p "$BACKUP_DIR"

if [ -n "${DATABASE_OWNER_URL:-}" ]; then
  pg_dump "$DATABASE_OWNER_URL" --format=custom --no-owner --no-acl >"$TMP_FILE"
else
  docker compose exec -T postgres \
    pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl >"$TMP_FILE"
fi

if [ ! -s "$TMP_FILE" ]; then
  echo "backup failed: $TMP_FILE is empty" >&2
  exit 1
fi

mv "$TMP_FILE" "$BACKUP_FILE"

SIZE_BYTES="$(wc -c <"$BACKUP_FILE" | tr -d ' ')"
echo "backup ok: $BACKUP_FILE (${SIZE_BYTES} bytes)"

find "$BACKUP_DIR" -maxdepth 1 -name 'envel-*.dump' -type f -mtime +"$BACKUP_RETENTION_DAYS" -delete
