#!/usr/bin/env bash
# Run only on a new CI runner. The private stack must never publish admin APIs.
set -euo pipefail
cd "$(dirname "$0")/.."
test ! -e .self-hosted
./payrako init
fingerprint=$(sha256sum .self-hosted/keys.env)
./payrako init
test "$fingerprint" = "$(sha256sum .self-hosted/keys.env)"
test "$(stat -c %a .self-hosted/keys.env)" = 600
export PRK_VERSION
PRK_VERSION=$(jq -er .version release.json)
base=(docker compose -p payrako-self-hosted --env-file .self-hosted/keys.env -f vps/compose.yaml)
for mode in private https; do
  args=()
  if [[ $mode = https ]]; then args=(--env-file vps/https.example); fi
  command=("${base[@]}" "${args[@]}" -f "vps/$mode.yaml")
  "${command[@]}" config --format json | jq -e --arg mode "$mode" '
    [.services|to_entries[]|select(.value.ports!=null)|.key]==["gateway"]
    and .services.dashboard.environment.PAYRAKO_PUBLIC=="1"
    and .services.dashboard.environment.DASHBOARD_PASSWORD==null
    and .services.worker.environment.PAYRAKO_CONSOLE_PRODUCTION==""
    and .services.live==null
    and .services.api.environment.PAYRAKO_LIVE_KEYS==null
    and .services.api.environment.POSTGRES_PASSWORD==null
    and (if $mode=="private" then
      all(.services.gateway.ports[];.host_ip=="127.0.0.1")
    else
      .services.dashboard.environment.SECURE_COOKIE=="true"
      and .services.worker.environment.SMTP_PASSWORD!=null
      and .services.api.environment.SMTP_PASSWORD==null
    end)' >/dev/null
  "${command[@]}" run --rm --no-deps gateway caddy validate --config /etc/caddy/Caddyfile
done
mv .self-hosted/keys.env .self-hosted/saved
if ./payrako init; then exit 1; fi
mv .self-hosted/saved .self-hosted/keys.env
