#!/bin/bash
# Checks that every public address in kong.yml reaches the path its service
# answers on. Runs Kong without a database against a stub that echoes the
# request path, so no microservice has to be running. Needs Docker only.

set -euo pipefail
cd "$(dirname "$0")"

RUN="kong-routing-test-$$"
cleanup() {
    docker rm -f "$RUN-kong" "$RUN-stub" >/dev/null 2>&1 || true
    docker network rm "$RUN" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$RUN" >/dev/null
docker run -d --name "$RUN-stub" --network "$RUN" \
    --network-alias user-service --network-alias invitation-service \
    --network-alias portfolio-service --network-alias shoot-service \
    --network-alias file-service node:24-alpine node -e '
      for (const port of [3002, 3003, 3004, 3005, 3006])
        require("http").createServer((q, r) => r.end(port + q.url)).listen(port)' >/dev/null
docker run -d --name "$RUN-kong" --network "$RUN" -p 127.0.0.1::8000 \
    -e KONG_DATABASE=off -e KONG_DECLARATIVE_CONFIG=/kong.yml \
    -v "$PWD/kong.yml:/kong.yml:ro" kong:3.7 >/dev/null

BASE="http://$(docker port "$RUN-kong" 8000/tcp | head -n1)"
for _ in $(seq 1 30); do
    curl -s -o /dev/null "$BASE" && break
    sleep 1
done

failed=0
check() {
    local got
    got=$(curl -s "$BASE$1")
    if [ "$got" = "$2" ]; then
        echo "✅ $1 -> $2"
    else
        echo "❌ $1 -> $got (expected $2)"
        failed=1
    fi
}

check /api/v1/users/42 3002/users/42
check /api/v1/invitations/42/send 3003/invitations/42/send
check /api/v1/magic-links/abc 3003/magic-link/abc
check /api/v1/sessions/abc 3003/sessions/abc
check /api/v1/portfolios/slug/mariages 3004/portfolios/slug/mariages
check /api/v1/galleries/42/images 3004/galleries/42/images
check /api/v1/stories/weddings/emma-louis 3004/stories/weddings/emma-louis
check /api/v1/contact 3007/contact
check "/api/v1/shoots?page=2" "3005/shoots?page=2"
check "/api/v1/files/42/download?resolution=thumb" "3006/files/42/download?resolution=thumb"

exit $failed
