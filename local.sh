#!/bin/sh
set -eu
cd "$(dirname "$0")"
# The shared sign-in form also displays this command for private VPS users.
if [ -f .self-hosted/keys.env ]; then
  if [ "${1:-}" = code ]; then exec ./payrako code; fi
  echo 'Use ./payrako for the VPS stack and a separate checkout for developer fixtures.' >&2
  exit 1
fi
export COMPOSE_PROJECT_NAME=payrako-app COMPOSE_FILE=compose.yaml:local.yaml
if [ -f .env.merchant ]; then
  export COMPOSE_FILE="$COMPOSE_FILE:merchant.yaml" COMPOSE_ENV_FILES=.env,.env.merchant
fi
if [ "${PAYRAKO_SMTP:-0}" = 1 ]; then
  export COMPOSE_FILE="$COMPOSE_FILE:smtp.yaml" COMPOSE_ENV_FILES="${COMPOSE_ENV_FILES:-.env},.env.smtp"
fi
if [ "${1:-up}" = up ]; then node vault.mjs init; fi
if [ -f "${PAYRAKO_VAULT_ENV:-.env.vault}" ]; then
  export COMPOSE_FILE="$COMPOSE_FILE:vault.yaml"
fi
if [ "${1:-up}" = enable-live ] || [ -f "${PAYRAKO_LIVE_ENV:-.env.vault-live}" ]; then
  node vault.mjs init live
  export COMPOSE_FILE="$COMPOSE_FILE:live.yaml"
elif [ -f "${PAYRAKO_LIVE_ENV:-.env.vault-live}.initialized" ]; then
  echo "Live keyring missing. Restore the protected backup." >&2
  exit 1
fi
case ",${PAYRAKO_SANDBOX_CONNECTORS:-}," in
  *,jeko,*) export COMPOSE_PROFILES="${COMPOSE_PROFILES:+$COMPOSE_PROFILES,}jeko" ;;
esac
case "${1:-up}" in
  up)
    if [ ! -f .env ]; then node configure.mjs; fi
    docker compose build
    docker compose up -d --wait --pull missing
    node smoke.mjs
    ;;
  enable-live)
    docker compose build api dashboard
    docker compose up -d --wait api live dashboard
    ;;
  rotate-live)
    for phase in prepare activate; do
      node vault.mjs "$phase" live
      docker compose up -d --wait --no-build --no-deps --force-recreate live
    done
    docker compose exec -T live node dist/bootstrap/rewrap-live.js
    node vault.mjs finish live
    ;;
  rotate-vault)
    # Ensure every reader has both keys before making the new key the writer.
    for phase in prepare activate; do
      node vault.mjs "$phase"
      docker compose up -d --wait --no-build --no-deps --force-recreate api worker
    done
    docker compose exec -T api node dist/bootstrap/rewrap.js
    node vault.mjs finish
    ;;
  code)
    address="${2:-}"
    if [ -z "$address" ]; then
      printf 'E-mail: ' >&2
      IFS= read -r address
    fi
    docker compose exec -T api node dist/bootstrap/mailbox.js "$address"
    ;;
  verify)
    node smoke.mjs
    node_modules/.bin/playwright test --reporter=list
    sh restore-test.sh
    ;;
  stop) docker compose stop ;;
  status) docker compose ps ;;
  *) echo 'Usage: sh local.sh [up|code|enable-live|rotate-live|rotate-vault|verify|stop|status]' >&2; exit 1 ;;
esac
