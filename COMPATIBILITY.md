# Compatibility

VPS release 0.1.0 uses API 0.1.0, UI 0.9.0, SDK 0.11.0 and PostgreSQL 17 with migrations 001–025. [release.json](release.json) is the authoritative source of component commits and SHA-256 digests. Linux amd64 and arm64 are supported. Keep local and VPS volumes separate. The following notes describe earlier development milestones.


Target Node 24 LTS and pnpm 11.20.0. The original API contract is 0.1.0. The refund reconciliation release pairs @payrako/ui 0.8.0 with @payrako/node 0.10.0 and core migration 024. The live process requires core migrations through 024. The first supported set is recorded in payrako/self-hosted release.json. Version each repository independently. Add a new contract version for breaking changes, preserve prior consumers during rollout, test mixed versions and document sunset dates before removal.

The additive POST endpoint `/v1/live/settlements` requires core migration 011. Upgrade the optional live service before enabling the new console. Keep the settlement tables and keys on rollback. The regular payment and webhook contracts remain compatible. New Stripe Checkout requests include PaymentIntent metadata for matching. Use verified references in the Payrako file format for historical sessions.

Statement sync adds `POST /v1/live/settlements/sources`, the settlement issue `source_changed` and the credit flag `changed`. Apply core migration 012 before upgrading the private live process and then the dashboard. Existing merchants start with no sources. Pause sources before rollback and keep the keyring and tables. Older settlement views cannot display amendments or exclude reversed credits. Keep the old live service offline until any affected evidence has been reviewed.

Reconciliation cases add `POST /v1/live/settlements/cases`. Apply migration 013 and upgrade the private live process before the dashboard. Payment-only receivers continue to work by default. Upgrade receivers to the combined SDK verifier before opting in to signed case events. Disable that subscription before downgrading a receiver. Preserve case journals, outstanding deliveries, read markers and keyrings across service rollback.

Merchant email and SMS add `POST /v1/live/settlements/notifications`. Apply migration 014 and upgrade the private live process before the dashboard. Channels start empty. Existing merchant webhooks, payment SDK and login mail remain independent. Before rollback pause the channels, check pending sends and keep the additive tables and live keyring.

Migration 015 adds optional delivery evidence. The private notification endpoint gains `track`, `untrack`, three history filters and additive read fields. The dashboard exposes `POST /hooks/alerts/{provider}/{channel}` separately from payment hooks. Upgrade the live service before the dashboard. Existing channels keep sending with tracking disabled. Disable tracking on every channel before downgrade.

Migration 016 introduces distinct live grants, limits and durable idempotency claims. A manual collection or route keeps its individual actor. A machine reservation must reference a tenant-scoped request and key. The SDK 0.2.0 adds the merchant v1 contract alongside existing sandbox calls. Use synchronized core and dashboard versions. Disable API traffic before rollback and retain the migrated schema and intent key. No historical collection is assigned to a machine key.

## Hosted merchant checkout

Core migration 017 adds versioned profiles and session reservations. Apply the migration and upgrade every live writer before activating the merchant or payer routes. Earlier API clients retain their original endpoints. Both web applications pin @payrako/ui 0.8.0. The merchant SDK adds checkout in 0.3.0. For rollback stop admissions, cancel open sessions and reconcile submitted orders before restoring previous images. Keep both tables and all key generations.

## Referenced live refunds

Apply migration 018 before upgrading the live process and dashboard. Existing keys retain their permissions. A new refunds grant is independent of payments. Operator approval and merchant activation both default to off. Upgrade the receiver to verifyAllMerchantEvents before opting into refund.updated. Keep the schema, webhook verification and reconciliation workers until all in-flight operations and deliveries are resolved. The sandbox and payer contracts remain unchanged.

Apply migration 019 and replace all live writers and workers before enabling dispute responses. The console adds a private dispute resource. The merchant API adds four operations requiring an explicit disputes grant. Existing keys and payment, checkout and refund contracts retain their prior semantics. Use verifyMerchantWebhook from the Node SDK 0.5.0 before opting in to dispute.updated. Disable the subscription and drain deliveries before downgrading a receiver. Stop responses and refunds on a live rollback and retain dispute history, reservations, keyrings and delivery state. Older binaries cannot enforce the new refund holds.

## Live subscriptions

Apply 020 before updating all live processes, dashboard and checkout. Leave the operator list empty until verification. Existing keys keep their scopes. Subscription authority requires a separate grant. The hosted checkout and the new subscription link use different bearer prefixes and endpoints. Existing webhook parsers retain their event unions. Use the 0.6.0 verifier `verifySubscriptionWebhook` before opting in to subscription events. Reconcile reserved charges before rolling back. See the [runbook](https://github.com/payrako/self-hosted-core/blob/main/docs/SUBSCRIPTIONS.md).

## Catalog billing

Apply core 021 and 022 before starting the live process. Upgrade the dashboard, checkout and SDK before opting into billing. Old API keys receive no new grant. Ordinary subscriptions retain the old creation contract. Billing agreements also appear in subscription reads and signed events. A one-time plan has one cycle and no automatic mandate. Its internal monthly calendar has no renewal. The optional payer billing object discloses trial, price adjustment and invoice summaries. Keep the original payment and subscription handlers. Reconcile each invoice by reference and payment ID. Before rollback suspend admission and stop workers. Keep customer envelopes, numbering, invoices, signing secrets and live vault keys intact. Never run pre-021 scheduling code on enrolled catalog agreements.

## Fiscal documents

Existing clients may keep the simple enrollment contract. Update consumers of `taxBps` to use the line breakdown for mixed rates and `amountDue` to display the amount to collect. A new opt-in `fiscal` grant requires `billing`. Apply 022 with schedulers stopped before enabling any fiscal writes. A pre-022 worker could ignore credit notes. After issuance use forward recovery with a compatible scheduler. Preserve the full database, encryption keys, tax revisions and separate invoice and credit-note counters.

## Credit note refunds

Migration 023 adds nullable links and a filtered uniqueness constraint on active refund attempts. Upgrade all writers and receivers before using `refund: true` or `refundCredit`. No existing note is automatically sent. Node 0.8.0 clients can continue issuing accounting credits. Read responses can include `refundEligibility`, `refunds`, `creditNoteId` and a payer-only `refundStatus`. Keep the new writer after any linked refund, including an unresolved reservation.

Migration 024 adds nullable statement references, read views, the opt-in `reconciliation` scope, the `refund` case kind and an optional watch setting. Old credentials grant no new rights. Existing CSVs parse, but debits without an exact refund ID require review. Older readers cannot present new discrepancies. Upgrade active readers and webhook handlers before opting in. To roll back, stop sync, disable the watch and revoke affected grants. Retain the schema and case history. Keep affected live readers offline until they support these records. The payer contract is unchanged.
