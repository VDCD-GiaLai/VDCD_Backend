#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# VDCD Database Backup Script (Daily Cron & Pre-Deploy Safe Dump)
# ═══════════════════════════════════════════════════════════════
set -euo pipefail

DEPLOY_DIR="/opt/vdcd"
BACKUP_DIR="$DEPLOY_DIR/backups"
PREFIX="${1:-daily}"
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/vdcd_db_${PREFIX}_${DATE}.sql.gz"
RETAIN_DAYS=${BACKUP_RETAIN_DAYS:-14}

mkdir -p "$BACKUP_DIR"

if [ -f "$DEPLOY_DIR/.env" ]; then
  DB_NAME=$(grep -E '^DB_NAME=' "$DEPLOY_DIR/.env" | cut -d'=' -f2- | tr -d '\r"' || echo "vdcd_db")
  DB_USER=$(grep -E '^DB_USER=' "$DEPLOY_DIR/.env" | cut -d'=' -f2- | tr -d '\r"' || echo "vdcd_user")
else
  DB_NAME="${DB_NAME:-vdcd_db}"
  DB_USER="${DB_USER:-vdcd_user}"
fi

if ! docker ps --format '{{.Names}}' | grep -q '^vdcd-postgres$'; then
  echo "[$(date -Is)] [WARN] Container vdcd-postgres is not running — skipping backup."
  exit 0
fi

echo "[$(date -Is)] Starting PostgreSQL backup ($DB_NAME) -> $BACKUP_FILE"
docker exec vdcd-postgres pg_dump -U "$DB_USER" -d "$DB_NAME" \
  --no-owner --no-privileges | gzip > "$BACKUP_FILE"

if [ ! -s "$BACKUP_FILE" ]; then
  rm -f "$BACKUP_FILE"
  echo "[$(date -Is)] [ERROR] Backup file is empty!"
  exit 1
fi

BACKUP_SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
echo "[$(date -Is)] Backup created: $BACKUP_FILE ($BACKUP_SIZE)"

# Giữ các bản backup trong RETAIN_DAYS ngày và tối đa 20 bản pre-deploy gần nhất
find "$BACKUP_DIR" -name "vdcd_db_*.sql.gz" -mtime +"$RETAIN_DAYS" -delete 2>/dev/null || true
ls -1t "$BACKUP_DIR"/vdcd_db_pre_deploy_*.sql.gz 2>/dev/null | tail -n +21 | xargs -r rm -f

REMAINING=$(find "$BACKUP_DIR" -name "vdcd_db_*.sql.gz" | wc -l)
echo "[$(date -Is)] Cleanup done — $REMAINING backup(s) retained"
