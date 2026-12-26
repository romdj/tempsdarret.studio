#!/bin/bash
# Loads kong.yml (services, routes, plugins) into the running Kong database.
# Edit kong.yml, then run this again.

set -euo pipefail
cd "$(dirname "$0")"

KONG_CONTAINER="${KONG_CONTAINER:-kong-gateway}"

docker cp kong.yml "$KONG_CONTAINER:/tmp/kong.yml"
docker exec "$KONG_CONTAINER" kong config db_import /tmp/kong.yml
docker exec "$KONG_CONTAINER" kong reload
echo "✅ Kong configuration loaded from kong.yml"
