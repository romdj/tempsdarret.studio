#!/bin/bash
# Checks every service each minute and reports to WATCH_PING_URL, an address
# from healthchecks.io or anything that works like it.
set -uo pipefail

checks=(
  http://user-service:3002/health
  http://invitation-service:3003/health
  http://portfolio-service:3004/health
  http://shoot-service:3005/health
  http://file-service:3006/health
  http://notification-service:3007/health
  # The website and the gateway
  http://frontend:3000/en
  http://kong:8000/api/v1/stories
)

every=${WATCH_SECONDS:-60}
[ -n "${WATCH_PING_URL:-}" ] || echo "WATCH_PING_URL is not set: problems only show in this log" >&2

previous=""
while true; do
  problems=""
  for url in "${checks[@]}"; do
    curl -fsS -m 10 -o /dev/null "$url" 2> /dev/null || problems+="No answer from $url"$'\n'
  done
  free=$(df --output=avail -BG /storage | tail -1 | tr -dc 0-9)
  [ "$free" -ge "${MINIMUM_FREE_GB:-50}" ] || problems+="Only $free GB left for photos"$'\n'
  # The database and Docker itself are on the system disk
  free=$(df --output=avail -BG / | tail -1 | tr -dc 0-9)
  [ "$free" -ge 10 ] || problems+="Only $free GB left on the system disk"$'\n'

  [ -z "$problems" ] || printf '%s' "$problems" >&2
  # One bad minute is a restart or an update. Two in a row is a problem.
  if [ -n "$problems" ] && [ -z "$previous" ]; then
    previous=$problems
    sleep "$every"
    continue
  fi
  previous=$problems
  if [ -n "${WATCH_PING_URL:-}" ]; then
    curl -fsS -m 10 --retry 2 -o /dev/null --data-raw "$problems" \
      "$WATCH_PING_URL${problems:+/fail}" || echo "Could not reach WATCH_PING_URL" >&2
  fi
  sleep "$every"
done
