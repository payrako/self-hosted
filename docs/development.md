# Payrako local sandbox

This is the entry point for the self-hosted demo. The default sandbox uses no live credentials or public endpoints. The separately enabled merchant tool below can send real payments. Tested on Apple Silicon with Docker Compose v5, PostgreSQL 17, Node 24.22.1 and pnpm 11.20.0.

## Start

Clone core, dashboard, checkout and deploy as sibling directories. No shared Git root or workspace is required. The web apps each carry an immutable snapshot of the UI package. The cloud repository is optional and contains no runtime code.

```sh
cd deploy
sh local.sh up
```

On the first run configure.mjs generates random credentials in a local .env file with mode 0600. Preserve it if you keep your database. The script builds the images, migrates PostgreSQL and checks a signed event and a refund. It uses project payrako-app and a dedicated Docker network. Set PAYRAKO_SUBNET in the environment before the first launch if the default subnet is taken. On macOS copy only the dashboard password without printing it.

```sh
awk -F= '$1=="DASHBOARD_PASSWORD"{printf "%s",$2}' .env | pbcopy
```

Open [Console](http://127.0.0.1:4601). The worker and API are separate processes. The [health check](http://127.0.0.1:4600/health) identifies sandbox. Checkout links on port 4602 come from action-required payments. The demo receiver listens at 4618. All exposed ports bind to loopback. Never publish the ports or proxy this demo to the internet.

Atlas and Boreal start connected. Toggle them in Connectors. Navigate to Routing, change priority, simulate a payment and publish. In Payments choose New operation and the customer action scenario. In the detail sheet open checkout and confirm, then return to see the receipt and refund. The activation link is valid for 15 minutes. The local receiver validates signatures and retains recent event IDs in memory.

## Personal access

For the historical demo leave email empty and enter the dashboard password. For an individual workspace choose Create account with a synthetic email. Request a code and in a trusted local terminal run `sh local.sh code`. Enter the same email. Paste the eight digits into the console within 15 minutes. The command is available only to the local Docker operator and prints a secret. Keep it out of logs and screen recordings. Password recovery follows the same path. Keep the eight MFA backup codes offline.

Create a first organization and merchant or join by invitation. The recipient sees the invitation after signing in with the verified address. In Settings manage team access, pause merchants, review events and revoke sessions. Personal sessions cannot access the isolated real-money tool. See [individual access](https://github.com/payrako/self-hosted-core/blob/main/docs/ACCESS.md) for permissions and migration details.

For automated checks on a disposable local mailbox stack use `PAYRAKO_E2E_ACCESS=1 sh local.sh verify`. To include the new merchant simulator journey, enable the Jèko emulator first and also set `PAYRAKO_E2E_ACCESS_JEKO=1`. Neither test uses real PSP credentials.

### Merchant environments

The default installation runs in Sandbox. Keep the optional live overlay off for a simulator-only deployment. An individual session starts in Sandbox for every merchant. Production requires an owner or administrator and an eligible merchant. The demo, team viewers and machine keys cannot change console environments. Choosing Production can expose real controls. It does not enroll an account, move funds or enable a public API.

With `live.yaml`, the API and private live service must share `PAYRAKO_CONSOLE_PRODUCTION`. Set the value in the Compose environment and recreate **both** processes on changes.

| Value with the live overlay | Console access |
| --- | --- |
| Unset or `managed` | Preserves manager access on an explicitly enabled live installation. |
| Comma-separated merchant IDs | Only listed merchants with eligible managers. |
| Explicit empty string | Production is locked for every console session. |

This policy covers personal sessions. Use the independent operational allowlists and credential controls to manage machine access, background tasks and existing payment links. The separate local trial is outside the console switch.

Back up and rehearse restoration, drain writers and apply core migration 025. Roll out API, worker, live service where installed and dashboard together. Reload older tabs. See [ADR 27](https://github.com/payrako/self-hosted-core/blob/main/docs/adr/0027-console-environments.md) for rollback and [request headers](https://github.com/payrako/self-hosted-core/blob/main/docs/ACCESS.md#merchant-environments) for scope checks.

On an isolated sandbox, run `PAYRAKO_E2E_ACCESS=1 PAYRAKO_E2E_NO_PRODUCTION=1 sh local.sh verify`. In the blocked-egress fixture described below, include `merchant environments` and `live vault` in the Playwright filter. Never run the live fixture tests against a merchant account.

### Personal merchant connections

The separate live process is optional. Initialize the sandbox first. Then use `sh local.sh enable-live` with the same simulator profile as startup. The command provisions a mode 0600 file named `.env.vault-live`, enables live.yaml and starts the service without a host port. This process can contact production Jèko, Stripe and Adyen, as well as configured reporting and notification providers. Use core migrations through 025 and keep the live service at one replica. Only the live process receives the live keyring. The console uses a personal manager session to access it. Demo users and test API keys have no access. No trial credentials are imported.

Choose Sandbox → Production → Open production. Confirm the correct merchant, then open Developers → PSP vault → Jèko. See [the operating guide](https://github.com/payrako/self-hosted-core/blob/main/docs/LIVE-COLLECTIONS.md) before connecting. Store discovery and verification use real read-only requests. Payment confirmation can initiate an actual collection. The default single-payment limit is 1,000 XOF. No public webhook is provisioned. The local service polls known requests for up to 24 hours.

For Stripe Checkout or Adyen Pay by Link, open the corresponding real-money tile under Developers → PSP vault. Read [the hosted collection guide](https://github.com/payrako/self-hosted-core/blob/main/docs/HOSTED-COLLECTIONS.md) before entering any credentials. Discovery contacts the processor but creates no charge. Only confirmation creates a payment link. EUR and USD limits are in cents, from 50 to `PAYRAKO_HOSTED_LIMIT` (default 1000). The limit is independent of Jèko’s `PAYRAKO_LIVE_LIMIT` in XOF. Only the processor collects card data. No public callback is created by this setup.

[Live routing](https://github.com/payrako/self-hosted-core/blob/main/docs/LIVE-ROUTING.md) is disabled until an administrator or owner publishes an enabled policy for the merchant. Install migrations through 020 before restarting the optional live process. Routing → Live routing lets an operator preview compatible EUR or USD paths without contacting the providers. Only confirmed collections use the live provider accounts. Rollback requires stopping intake, waiting for checks and reconciling any dispatched orders. Preserve all routing tables.

Open **Reconciliation → Live reconciliation** to inspect original-provider checks, signed receipts and delivery outcomes. [The webhook guide](https://github.com/payrako/self-hosted-core/blob/main/docs/LIVE-WEBHOOKS.md) covers setup, retries, evidence and recovery. The local stack provides no public ingress. Outbound notifications require an explicit merchant destination and a successful signed test. Only enable this on infrastructure with controlled egress. A live rollback must stop the newer writers and delivery worker together and preserve their tables.

Keep the database, operator settings and keyrings in independently protected backups. Use `sh local.sh rotate-live` for the live wrapping key. Plan for service restarts and expired reviews. Never replace a lost file by generating a new ring. Keep previous keys for restoration. Production hosting requires additional isolation and a managed key service.

To verify the live UI offline, use a disposable project with a dedicated `PAYRAKO_LIVE_ENV=.env.vault-live-fixture`, generate that file via `node vault.mjs init live`, and append `live.yaml:test/live.override.yaml` to its Compose file list. The fixture uses an internal network and replaces the HTTP transport. Set `PAYRAKO_E2E_ACCESS=1 PAYRAKO_E2E_CREDENTIALS=1 PAYRAKO_E2E_LIVE=fixture` and run `pnpm exec playwright test test/accounts.spec.mjs -g "live vault|hosted checkout|smart routing|live sync"`. The test checks the fixture process before entering any example credentials.

### Individual application keys and the PSP vault

The standard startup creates a separate .env.vault file in mode 0600. Only the API and worker use vault.yaml. The environment file, its initialization marker and any pending writes are ignored by Git. Back up the keyring separately and securely before storing credentials. Keep the same file on subsequent starts and when restoring your database. A missing keyring after initialization requires restoration. A raw Compose launch without the override does not enable the vault. Docker operators can read local service environments. Keep the host private. Never publish unredacted Compose configurations, container inspection results, console responses or traces.

From a personal merchant workspace open Developers. Issue a minimally scoped API key and store it on the application server. The test section of the PSP vault uses test credentials only. The optional Jèko adapter generates local test material. It does not import the credentials from the separate merchant process. See the [contract and runbook](https://github.com/payrako/self-hosted-core/blob/main/docs/CREDENTIALS.md).

For an operator rotation, back up the keyring and database first. Use the same simulator settings and images as for startup. Allow for brief API downtime, keep a single operator in charge and run `sh local.sh rotate-vault`. This stages the new wrapping key on readers, restarts the API and worker with the new writer, checks and rewraps the data keys, then records completion. On interruption, keep both keys and resume the same command. If a partial file remains, verify the existing ring and recover the interrupted write from protected storage before resuming. The command retains old wrapping keys for existing backups. Protect the updated file and retire old keys only after confirming no current data or retained backup needs them. Rotation is not a remedy for credentials already exposed to a third party.

On a fresh disposable stack use `PAYRAKO_E2E_ACCESS=1 PAYRAKO_E2E_CREDENTIALS=1 sh local.sh verify`. Set `PAYRAKO_E2E_ACCESS_JEKO=1` too when the Jèko emulator is available. The tests use random sandbox credentials and do not call a real PSP.

### Optional test mailbox

No email leaves the default sandbox. To evaluate SMTP with a dedicated test sink that captures all mail, set SMTP_HOST, SMTP_USER, SMTP_PASSWORD and SMTP_FROM in a private, ignored .env.smtp file (mode 0600). Use `PAYRAKO_SMTP=1 sh local.sh up` to include smtp.yaml. Use the same flag for subsequent commands. The worker uses implicit TLS on port 465. The local code reader is disabled in this mode. Previously queued local messages never become eligible for SMTP. Do not use a relay that forwards to actual users. To return to the local mailbox restart with `sh local.sh up` without the flag.

## Optional historical fixtures

```sh
docker compose -p payrako-app -f compose.yaml -f local.yaml exec -T api node dist/fixtures.js --demo
```

Imports deterministic sample payment rows into demo once, only in sandbox. The history is synthetic and marked sample. It sends no webhooks. Backups, metrics, reports and operation exports include these rows.

## Verify and manage

```sh
pnpm install --ignore-scripts --frozen-lockfile
pnpm exec playwright install chromium
sh local.sh verify
sh local.sh status
sh local.sh stop
```

Verification writes synthetic operations and publishes test rule versions. Run only in a disposable sandbox. restore-test.sh streams a dump to an isolated temporary database and validates inbox uniqueness and effects. It only drops the database it created. test-db.yaml is for isolated backend tests on port 55468, with a different Compose project name. It is not required to use the application.

## Versioning

See release.json for local image IDs and source commits. Registry manifest digests must be verified separately after an authorized publication. Set CORE_IMAGE, DASHBOARD_IMAGE and CHECKOUT_IMAGE to immutable registry references before using compose.yaml without local.yaml. The release path is `node configure.mjs && docker compose up -d --wait` in a fresh directory with the image variables configured. No registry images have been released. Inspect payrako/self-hosted-core docs/architecture before making cross-repository changes.

## Integration workflow

The manual Sandbox integration workflow is limited to main and builds the exact core, dashboard and checkout commits in release.json on an ephemeral runner. It never requests cloud or production credentials. While the source repositories are private, it requires PAYRAKO_READ_TOKEN scoped to read the contents of only those three repositories. Keep that secret out of pull request jobs. The ordinary Verify workflow validates the standalone deploy checkout without cross-repository access. To reproduce the integration locally, use the pinned sibling revisions, install Playwright, then run the startup and verification steps above.

## Frontend verification

Run sh local.sh verify with the application running. The Chromium journeys exercise both consumer apps, server-validated routing, preserved draft errors, mobile filters, theme switching, command palette focus, webhook inspection and the locked environment. The keyboard tests run with reduced motion. The axe checks sample the rendered page after finite animations, including the checkout, dialog, mobile menu and dark overview. They complement manual checks for contrast, clipping and assistive technology.

To capture sandbox screenshots only, set CAPTURE to a private local directory before verification. Traces are off because URLs can contain checkout capabilities. Keep .env, browser profiles and test-results outside Git.

## Optional sandbox processors

Leave `PAYRAKO_SANDBOX_CONNECTORS` empty for the default v1 sandbox. On a dedicated test stack with a reviewed core image, run `PAYRAKO_SANDBOX_CONNECTORS=cobalt sh local.sh up` to include the optional local EUR/USD simulator in both API and worker. Preserve the setting on subsequent starts. Use the same build and catalog on all processes before connecting an account. Connect the processor in the console, add it to Routing and simulate before publishing.

The opt-in integration test creates a payment and refund. Use a fresh disposable database with no prior policies. In a separate checkout with free loopback ports, run the following before the regular smoke or browser tests, which publish their own policy versions.

```sh
node configure.mjs
pnpm install --frozen-lockfile --ignore-scripts
export COMPOSE_PROJECT_NAME=payrako-cobalt-test COMPOSE_FILE=compose.yaml:local.yaml
export PAYRAKO_SANDBOX_CONNECTORS=cobalt
docker compose up -d --build --wait dashboard worker
PAYRAKO_E2E_COBALT=1 pnpm exec playwright test test/extension.spec.mjs
docker compose stop
```

Override `PAYRAKO_TEST_API_PORT` and `PAYRAKO_TEST_DASHBOARD_PORT` for other loopback ports. The [connector guide](https://github.com/payrako/self-hosted-core/blob/main/docs/CONNECTORS.md) covers withdrawal and rollback.

## Jèko direct payments

Start the [local Jèko emulator](https://github.com/payrako/self-hosted-core/blob/main/docs/JEKO.md) with `PAYRAKO_SANDBOX_CONNECTORS=jeko sh local.sh up`. For a persistent selection, add both `PAYRAKO_SANDBOX_CONNECTORS=jeko` and `COMPOSE_PROFILES=jeko` to the untracked local .env file. If using multiple extensions, include all of them in the connector list. Back up existing data before starting the updated images. Migration 004 adds two nullable attempt fields.

The API and worker call only the emulator service. The operator simulator listens on loopback port 4619, configurable with `JEKO_TEST_PORT`. It keeps its test ledger in memory. Connect Jèko for the merchant, add it to a rule and simulate a direct XOF payment before publishing. Use fictional numbers only. This profile uses neither a provider account nor live keys.

For the optional five-operator test, use a separate checkout with a fresh database, unused loopback ports and the initial policy. Run this before the standard smoke suite.

```sh
node configure.mjs
pnpm install --frozen-lockfile --ignore-scripts
pnpm exec playwright install chromium
export COMPOSE_PROJECT_NAME=payrako-jeko-test COMPOSE_FILE=compose.yaml:local.yaml
export PAYRAKO_SANDBOX_CONNECTORS=jeko COMPOSE_PROFILES=jeko
docker compose up -d --build --wait dashboard worker jeko-test
PAYRAKO_E2E_JEKO=1 pnpm exec playwright test test/jeko.spec.mjs
docker compose stop
```

The browser test blocks external requests, checks the mobile form and verifies one confirmed attempt per operator. It intentionally changes the disposable merchant account and policy.

## Optional local Jèko merchant test

**Real money.** This opt-in service is for one trusted merchant at a local console. Never share the password or expose the ports. No merchant credentials are required for any sandbox operation or automated test.

From an existing local installation, run the following once. The first command uses exclusive creation and refuses to overwrite existing keys.

```sh
node enable-merchant.mjs
sh local.sh up
```

The local script includes `merchant.yaml` while `.env.merchant` is present. Keep this untracked mode-0600 file private, stable and backed up separately from the volume. It contains two random service secrets. Do not put a Jèko key in it. The merchant service owns the encryption key and uses a dedicated SQLite volume. The dashboard gets only the service token. The sandbox uses neither. Set `PAYRAKO_TRIAL_SUBNET` before first startup if the additional subnet conflicts.

Open [the merchant workspace](http://127.0.0.1:4601/jeko). See [the complete instructions](https://github.com/payrako/self-hosted-core/blob/main/docs/JEKO-MERCHANT.md) for permissions, return pages, the 1,000 XOF limit and recovery. No request to Jèko occurs at boot. `sh local.sh verify` continues to exercise simulated payment routes only.

To disable, reconcile open receipts, remove the stored keys from the merchant page, and revoke them at Jèko as appropriate. Run `sh local.sh stop` before moving `.env.merchant` to secure offline storage. Then restart with `sh local.sh up`. Preserve the separate merchant volume and key together across upgrades. The sandbox database restore drill does not include this volume.

### Offline browser verification

Use a fresh disposable clone, unused ports, a separate project name and freshly generated local secrets. The last Compose file forces the in-memory test transport on an internal network. It requires Docker Compose with support for `!override` and `!reset`. The test never needs merchant credentials.

```sh
node configure.mjs
node enable-merchant.mjs
pnpm install --frozen-lockfile --ignore-scripts
pnpm exec playwright install chromium
export COMPOSE_PROJECT_NAME=payrako-merchant-fixture
export COMPOSE_ENV_FILES=.env,.env.merchant
export COMPOSE_FILE=compose.yaml:local.yaml:merchant.yaml:test/merchant.override.yaml
docker compose up -d --build --wait dashboard merchant-trial
PAYRAKO_TEST_DASHBOARD_PORT=4601 PAYRAKO_E2E_MERCHANT=fixture pnpm exec playwright test test/merchant.spec.mjs
docker compose stop
```

## Bank settlement reconciliation

Use the private live console with core migrations through 020 and a personal merchant manager account. The [statement guide](https://github.com/payrako/self-hosted-core/blob/main/docs/BANK-SETTLEMENTS.md) describes the input formats and correction procedure. No new bank secrets, ports or workers are needed. Back up PostgreSQL and the existing keyrings before upgrading. Apply migrations before restarting the live service and dashboard. Retain all tables when rolling back application images.

The live vault test in the isolated browser job follows a simulated signed confirmation through fee and bank reconciliation. It uses generated statements and the local transport. Never supply a merchant key or a real bank file for that job.

## Scheduled statements and reference gateway

The optional private live process runs [statement sync](https://github.com/payrako/self-hosted-core/blob/main/docs/STATEMENT-SYNC.md) after migration 012. It makes no reporting requests until an owner or administrator enables a source. The reporting material uses the live keyring. Keep single-replica operation for the other live jobs. Allow HTTPS egress to the configured public host and the required provider endpoints only. Suspend scheduled reads before rollback. Protect PostgreSQL and every wrapping key generation together.

Use Qonto directly or feed the bank's own exported credits into a numbered HTTPS stream. A second stream may carry normalized processor statements, including Jèko. The optional [reference server](statement-gateway.mjs) serves prepared files. Run a separate process and dedicated read-only directory per merchant and source. An upstream job must export, normalize and atomically rename each complete batch to `1.csv`, `2.csv` and so on. Keep files outside this repository. A missing sequence returns 204 and preserves the cursor.

1. Use Node 24 on a Unix host. Set `PAYRAKO_STATEMENT_DIR` to a private read-only directory containing only the stream. Inject `PAYRAKO_STATEMENT_TOKEN` from a secrets manager, using 32 random bytes encoded as base64url. The optional `PAYRAKO_STATEMENT_PORT` defaults to 8097.
2. Run `node statement-gateway.mjs` as an unprivileged service. It binds to loopback. At a TLS reverse proxy expose only `GET /statements` with the query and Authorization header preserved. Disable response caching, sensitive logging and redirects. Apply rate and connection limits. Do not expose the directory itself.
3. In **Bank payouts → Sync sources**, choose the correct gateway, enter the public HTTPS endpoint ending in `/statements`, the matching credential and the first sequence. The client appends the query. Confirm the first read and compare totals. Rotate both ends together during a pause. Never reuse Payrako or provider credentials in this field.

Run `node --test test/statement-gateway.mjs` for the local HTTP contract. The separate integration suite uses an internal Docker network, synthetic statements and injected transports. Neither the gateway nor a new public port is enabled by Compose.

## Reconciliation cases

Apply migrations through 020 before upgrading the optional live process, then start the matching dashboard. The [operator guide](https://github.com/payrako/self-hosted-core/blob/main/docs/DISCREPANCIES.md) describes automatic checks, signed alerts, retention and rollback. No new ports, processes or keys are required. Check watch backlog and failed deliveries in addition to the worker logs. Upgrade the receiver before enabling alerts. Payment destinations start with case alerts disabled.

The isolated browser suite uses `test/live.override.yaml` with generated test material and local transports. The discrepancy scenario verifies recovery from a denied statement read, including automatic closure after credential replacement and successful import. It must never target a real receiver or merchant.

## Merchant email and SMS

The [alert guide](https://github.com/payrako/self-hosted-core/blob/main/docs/NOTIFICATIONS.md) covers the optional live process after migration 014. The worker shares its live keyring. No provider keys are needed to upgrade. Merchant channels start empty. Use the dashboard to enroll each recipient and enter that merchant's dedicated key. A confirmed enrollment, code resend or test can contact a real provider and incur charges even from a locally hosted console. Account recovery keeps its own mail transport.

Allow outbound HTTPS only to the selected provider hosts, as needed for notifications. These are `api.resend.com`, `api.brevo.com`, `api.twilio.com` and `api.djosend.com`. Keep the vault keyring and the database in separate protected backups. Pause channels before rollback and review uncertain sends before resuming.

The isolated `notification channels` scenario exercises Resend and Djosend with test-only transports, validates all four local icons and verifies recipient confirmation, incident delivery, error review and channel controls. The fixture replaces the network boundary. Keep this override out of merchant environments.

## Alert delivery callbacks

Apply core migration 015 before restarting the optional live process and the dashboard. No channel starts tracking automatically. To accept reports, publish only `POST /hooks/alerts/{provider}/{channel}` from the dashboard on a trusted HTTPS host. Set `PAYRAKO_ALERT_ORIGIN` for Compose to that public origin, without a path. Twilio requires this value. The other providers also accept manual registration of the path under the console origin. Never use the example origin in the test override for real traffic.

Pass through the original bytes, content type and [provider-specific signature headers](https://github.com/payrako/self-hosted-core/blob/main/docs/ALERT-DELIVERY.md). Brevo needs its dedicated bearer token on its hook route. Disable header and body logging. Keep the live process private. Disable tracking and remove provider subscriptions before reverting to older images.

The isolated browser suite exercises both JSON and form callbacks, including duplicate events, modified payloads, merchant review and token setup. Its origin is reserved for tests. All callbacks are posted locally and outbound transports are simulated.

## Live merchant payment API

The [runbook](https://github.com/payrako/self-hosted-core/blob/main/docs/MERCHANT-API.md) covers the opt-in contract on the live process. Apply migrations through 020. No port or domain is published. No merchant is approved by default. Never expose this local stack directly to the Internet. For a separate approved environment set PAYRAKO_API_MERCHANTS to an explicit comma-separated allowlist of merchant UUIDs, PAYRAKO_API_DAILY_LIMIT to the operator budget (default 100) and PAYRAKO_API_INTENT_KEY to an independent, stable 32-byte secret in lowercase hex. Provide the secret via secured runtime injection. Back it up separately with the appropriate key generations. A lost key breaks matching replays. Do not substitute an existing sandbox credential.

Only route the exact merchant payment endpoints on a trusted TLS API host. Retain authorization and idempotency headers while disabling request and response logging. Never forward /v1/live/* publicly. Block new calls, reconcile and preserve the API history before rollback. The browser fixture supplies synthetic admission and an ephemeral key on a container network with no external access. Never load that override outside disposable tests.

## Merchant checkout

The live overlay adds the dedicated PAYRAKO_CHECKOUT_ORIGIN on both the live process and the payer frontend. Leave it empty in local installations. PAYRAKO_CHECKOUT_SIGNING_KEY and the optional merchant UUID to HTTPS URL map PAYRAKO_CHECKOUT_RETURNS are private live-process configuration. Never give either signing or merchant keys to the frontend. Apply 017 and follow [the deployment sequence](https://github.com/payrako/self-hosted-core/blob/main/docs/CHECKOUT.md) before any admission. The local Docker layout is a development stack.

The live test override provides an isolated network and ephemeral, synthetic credentials. Set PAYRAKO_TEST_CHECKOUT_PORT to match the loopback port for that isolated fixture. The production checkout scenario covers theme import and publication, CSP, keyboard navigation, accessible layouts, receipt-driven success, Stripe handoff and cancellation. Do not apply the test override to a merchant deployment.

## Referenced refunds

Apply core 020 before starting the live overlay. Leave `PAYRAKO_REFUND_MERCHANTS` empty to disable new requests. This independent list accepts comma-separated merchant UUIDs. `PAYRAKO_REFUND_DAILY_LIMIT` caps new intents per merchant per UTC day and defaults to 100. The merchant must also activate refunds with MFA. Machine access needs the existing API admission and the explicit refunds permission. No merchant API port is published. Consult the [runbook](https://github.com/payrako/self-hosted-core/blob/main/docs/REFUNDS.md) for the HTTPS allowlist, original-account requirements and signed processor events.

The live fixture accepts only synthetic traffic. Its refund browser test starts with a paid Stripe order, rejects an excess return, checks step-up and the remaining balance, then returns the remainder. Scope that test to the isolated compose project. Keep the main installation's admission lists empty during testing.

## Disputes and chargebacks

Back up the database and apply 020 before replacing all live workers, then the dashboard. Configure signed processor events first. The private overlay leaves `PAYRAKO_DISPUTE_MERCHANTS` empty by default. To enable real responses set the approved comma-separated merchant UUIDs on the private live process and enable responses per merchant under Developers → Disputes using MFA. Machine clients also need `PAYRAKO_API_MERCHANTS` and a dedicated `disputes` scope. Keep live port 4603 private and follow the [dispute runbook](https://github.com/payrako/self-hosted-core/blob/main/docs/DISPUTES.md) for the exact public routes, attachment limits, provider roles, independent delivery subscription and rollback. The fixture-only suite simulates chargebacks. No real provider operation is part of installation or CI.

## Live subscriptions

Keep `PAYRAKO_SUBSCRIPTION_MERCHANTS` empty during rollout. Back up PostgreSQL and apply 020 before updating every writer, the dashboard and checkout. Set a separate HTTPS checkout origin and signing secret as described above. Configure the original PSP and signed callbacks. Then use a comma-separated list of merchant UUIDs for explicit admission. A merchant manager must also opt in with MFA. Server issuance separately requires API admission and the `subscriptions` key permission. New payment attempts share the merchant's UTC budget. A key rotation leaves existing agreements intact. Keep cancellation available when disabling new admissions.

See [the runbook](https://github.com/payrako/self-hosted-core/blob/main/docs/SUBSCRIPTIONS.md) for recovery and supported account types. The offline live fixture exercises the signed callback, payer checkout, pause, resume and cancellation with synthetic credentials. It requires its own isolated checkout port. It never sends the link to an external provider.

## Automated billing

Apply core migrations through 023 with all schedulers stopped, then start the matching live service, dashboard and checkout. Keep `PAYRAKO_BILLING_MERCHANTS` empty until the [billing checklist](https://github.com/payrako/self-hosted-core/blob/main/docs/BILLING.md) is complete. This comma-separated UUID list is independent of `PAYRAKO_SUBSCRIPTION_MERCHANTS` and `PAYRAKO_API_MERCHANTS`. Each merchant must also enable their profile. Include the catalog, encrypted customers, numbering, outbox, vault keys and checkout signing key in recovery planning. Do not roll a scheduler back below 022 after fiscal writes. The isolated `live billing` browser fixture uses synthetic accounts and a fake PSP.

## Country taxes and credit notes

Rehearse 022 on a backup. Leave all live allowlists empty until the [fiscal document checks](https://github.com/payrako/self-hosted-core/blob/main/docs/FISCAL.md) are complete. Confirm invoice, credit note and payment reconciliation before opening access. The isolated `live fiscal` browser scenario covers multi-line enrollment, partial credit, stale totals and merchant/payer PDFs using fixture data. Run it alongside `live billing` to verify the single-plan path.

## Credit note refunds

Rehearse 023 after 022 with writers stopped. No new environment variable is required. Both `PAYRAKO_BILLING_MERCHANTS` and `PAYRAKO_REFUND_MERCHANTS` default to closed. Read the [settlement procedure](https://github.com/payrako/self-hosted-core/blob/main/docs/CREDIT-REFUNDS.md) before any merchant opt-in and run the isolated `live credit refunds` browser scenario with the live fixture. Review outstanding reservations before any rollback. Keep the database and signed observations and recover forward once linked attempts exist.

The legacy `merchant.spec.mjs` Jèko trial intentionally supports one payment per instance. When repeating the browser suite in an isolated test project, start a fresh `merchant-trial` fixture from `test/merchant.override.yaml` first. Its in-memory journal retains the confirmed trial when credentials are removed. No database reset is needed.

## Refund and credit note reconciliation

Apply migration 024 after 023 using a tested backup with schedulers paused. No production allowlist, bank credentials or alert destination is enabled by the migration. Use the [reconciliation runbook](https://github.com/payrako/self-hosted-core/blob/main/docs/RETURN-RECONCILIATION.md) for the optional live service and SDK 0.10.0. Validate with the isolated live fixture and the `live credit refunds` Playwright scenario. It uses simulated processor callbacks, a standard payout and a bank credit, checks both the waiting and reconciled states and follows the link back to the original payout. See [compatibility](COMPATIBILITY.md) before changing versions.

## Bilingual browser checks

Run `pnpm exec playwright test test/language.spec.mjs` against an isolated local sandbox with the dashboard, worker and checkout running. Set `PAYRAKO_TEST_DASHBOARD_PORT` and `PAYRAKO_TEST_CHECKOUT_PORT` if the ports differ from the defaults. Use the local demo password provided by the test environment.

The suite covers switching languages with an active form, sign-in errors, the dashboard and ledger, expired links and unconfirmed payment results. The checkout status scenario intercepts the session call locally and verifies that only read requests occur. Use the existing merchant and live fixtures for the full account, billing, alert and reconciliation journeys.
