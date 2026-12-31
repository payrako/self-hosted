#!/usr/bin/env bash
set -euo pipefail
./payrako up
./payrako stop
./payrako up
./payrako backup
dump=$(find .self-hosted/backups -name '*.dump' -print -quit)
test -s "$dump"
if ./payrako restore "$dump"; then exit 1; fi
# Discard only this job's ephemeral fixture, never a user installation.
test "$GITHUB_ACTIONS" = true
test "$RUNNER_ENVIRONMENT" = github-hosted
PRK_VERSION=$(jq -er .version release.json) docker compose -p payrako-self-hosted --env-file .self-hosted/keys.env -f vps/compose.yaml -f vps/private.yaml down --volumes
./payrako restore "$dump"
./payrako up
