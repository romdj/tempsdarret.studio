#!/bin/bash
# Saves the database and the photos to the encrypted backup.
#   backup.sh          one backup, now
#   backup.sh nightly  one every night at BACKUP_HOUR
set -euo pipefail

ping() {
  [ -z "${BACKUP_PING_URL:-}" ] || curl -fsS -m 10 --retry 3 -o /dev/null "$BACKUP_PING_URL$1" || true
}

backup() {
  restic cat config > /dev/null 2>&1 || restic init
  # The database goes first: photos uploaded meanwhile are then extra files in
  # the backup, never entries that point to a missing file.
  # pipefail does not reach restic, so the dump is checked before it is saved.
  local dump=/tmp/mongo.archive.gz
  mongodump --quiet --host mongodb --username admin --password "$MONGO_PASSWORD" \
    --authenticationDatabase admin --gzip --archive="$dump"
  # ZIPs are left out: the service makes them again when a client asks
  restic backup --host tempsdarret --tag nightly --exclude '.*.upload' "$dump" /storage/files
  rm -f "$dump"
  # A deleted shoot leaves the backup too once these days have passed
  restic forget --host tempsdarret --keep-within "${BACKUP_KEEP_DAYS:-14}d" --prune
  restic check
}

if [ "${1:-}" != nightly ]; then
  backup
  exit
fi

while true; do
  next=$(date -d "today ${BACKUP_HOUR:-3}:00" +%s)
  [ "$next" -gt "$(date +%s)" ] || next=$(date -d "tomorrow ${BACKUP_HOUR:-3}:00" +%s)
  sleep $((next - $(date +%s)))
  # In its own process: `set -e` does not apply inside an `if`
  if "$0"; then ping ""; else echo "Backup failed" >&2; ping /fail; fi
done
