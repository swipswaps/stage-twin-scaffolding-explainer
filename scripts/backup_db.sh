#!/usr/bin/env bash
run_backup() {
  DB_FILE="data/stage_twin.db"; BACKUP_DIR="data/backups"; TS="$(date -u +%Y%m%dT%H%M%SZ)"
  mkdir -p "$BACKUP_DIR"
  if [ ! -f "$DB_FILE" ]; then printf '[INFO] Database not found at %s\n' "$DB_FILE"; return 0; fi
  python3 -c "
import sqlite3
src = sqlite3.connect('${DB_FILE}')
ck = src.execute('PRAGMA wal_checkpoint(TRUNCATE);').fetchall()
print('checkpoint (busy,log,checkpointed):', ck)
dst = sqlite3.connect('${BACKUP_DIR}/stage_twin_${TS}.db')
src.backup(dst)
ic = dst.execute('PRAGMA integrity_check;').fetchall()
print('integrity_check:', ic)
assert ic == [('ok',)], 'backup failed integrity_check'
dst.close(); src.close()
print('[PASS] WAL backup verified:', '${BACKUP_DIR}/stage_twin_${TS}.db')
"
}
run_backup
