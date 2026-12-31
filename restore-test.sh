#!/bin/sh
set -eu
# The disposable database lives inside the local sandbox container only.
simulations="$(docker compose exec -T api node -e 'process.stdout.write(require("./dist/psp").catalog.simulations.join(","))')"
test -n "$simulations"
docker compose exec -T -e SIMULATIONS="$simulations" db sh -eu <<'SH'
export PGUSER=payrako
target="drill_$(date +%s)_$$"
createdb "$target"
trap 'dropdb "$target"' EXIT
pg_dump --no-owner --no-privileges payrako | psql -q -v ON_ERROR_STOP=1 -d "$target" >/dev/null
psql -v ON_ERROR_STOP=1 -v simulations="$SIMULATIONS" -d "$target" <<'SQL'
SET payrako.simulations = :'simulations';
DO $$
DECLARE initial bigint;
BEGIN
 SELECT count(*) INTO initial FROM simulator_effects;
 IF initial=0 THEN RAISE EXCEPTION 'Run smoke.mjs first'; END IF;
 -- Replay all signed outcome identities twice through the inbox constraint.
 INSERT INTO inbox(tenant,source,event_id) SELECT tenant,provider,id FROM simulator_effects ON CONFLICT DO NOTHING;
 INSERT INTO inbox(tenant,source,event_id) SELECT tenant,provider,id FROM simulator_effects ON CONFLICT DO NOTHING;
 IF FOUND THEN RAISE EXCEPTION 'Inbox accepted duplicates'; END IF;
 IF (SELECT count(*) FROM simulator_effects) <> initial THEN RAISE EXCEPTION 'Unexpected effects'; END IF;
 IF EXISTS (SELECT o.id FROM operations o WHERE o.state='succeeded'
   AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.operation=o.id AND a.tenant=o.tenant
      AND a.status='confirmed' AND NOT (a.provider=ANY(string_to_array(current_setting('payrako.simulations'),','))))
   AND NOT EXISTS(SELECT 1 FROM simulator_effects e WHERE e.operation=o.id AND e.tenant=o.tenant)) THEN RAISE EXCEPTION 'Missing effect'; END IF;
 RAISE NOTICE 'Restore OK: % independent simulated effects',initial;
END $$;
SQL
SH
