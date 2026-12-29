#!/bin/bash
# Puts a backup back: the database is replaced, and so are the photos.
#   restore.sh [snapshot]   the latest one unless a snapshot is named
# Run it with the services stopped, see the README.
set -euo pipefail

work=$(mktemp -d -p /storage .restore.XXXXXX)
trap 'rm -rf "$work"' EXIT
restic restore "${1:-latest}" --host tempsdarret --target "$work"

# Everything is here before anything is replaced
[ -s "$work/tmp/mongo.archive.gz" ] && [ -d "$work/storage/files" ]
# Database accounts stay as they are: this machine may have another password.
mongorestore --quiet --nsExclude 'admin.*' --host mongodb --username admin --password "$MONGO_PASSWORD" \
  --authenticationDatabase admin --drop --gzip --archive="$work/tmp/mongo.archive.gz"
rm -rf /storage/files
mv "$work/storage/files" /storage/files
echo "Restored $(find /storage/files -type f | wc -l) files and the database"
