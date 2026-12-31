# Operator guide

[Quick start](../README.md#quick-start) · [Guide en français](fr.md) · [Release manifest](../release.json)

The VPS stack is named `payrako-self-hosted`. Use the launcher from this directory. The root `compose.yaml` and `local.sh` belong to the [developer fixtures](development.md). They use different ports, credentials and volumes.

## Network and access

Private mode binds the three gateway ports to IPv4 loopback. Use [Docker Engine 28 or newer](https://docs.docker.com/engine/network/port-publishing/) and the SSH tunnel in the quick start. PostgreSQL, the worker, the event sink and the internal API never need host ports. The dashboard has individual accounts. The gateway accepts the sandbox operations endpoints, restricts access to test keys and keeps internal authentication routes private.

Restrict Docker and SSH access to trusted operators. `./payrako code` reads a private registration or recovery message. Do not run it on behalf of an unverified third party. Keep the shell and all backups private. The launcher never sources an environment file as shell code.

## Optional HTTPS and email

The following steps expose the console, checkout and sandbox API to the internet. Anyone with a reachable mailbox can register. Keep private mode if you need an internal-only instance.

1. Choose a base domain you control. For `payments.example.org`, create DNS records for `app.payments.example.org`, `api.payments.example.org` and `checkout.payments.example.org`. Remove stale IPv6 records. Permit inbound TCP 80 and 443 for [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https). Use a dedicated host where these ports are free. Keep database and private gateway ports closed.
2. Verify the sender with your mail provider. Use SMTP with implicit TLS on port 465. With [Resend](https://resend.com/docs/send-with-smtp) use `smtp.resend.com`, username `resend` and a sending-only key restricted to your domain.
3. Stop the private profile, copy the template once and edit all five fields on the VPS. The base domain is lowercase without a scheme or slash. Follow [Compose quoting rules](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/), including single quotes around passwords containing dollar signs.

```sh
./payrako stop
test -e .self-hosted/https.env || install -m 600 vps/https.example .self-hosted/https.env
nano .self-hosted/https.env
```

4. Run `./payrako up` and `./payrako check`. Allow time for certificates. Open the app subdomain and verify receipt of your registration email. The test mailbox is disabled while SMTP is active. The SMTP password goes to the worker alone.
5. To return to private mode, run `./payrako stop` first, move `.self-hosted/https.env` to protected storage, run `./payrako up` and reconnect via SSH. Stop the old profile before changing settings. A missing or invalid configuration must never leave an old public gateway running unnoticed.

## Backups and recovery

Schedule `./payrako backup` according to your recovery objective. It writes a PostgreSQL custom-format snapshot below `.self-hosted/backups/` and checks its table of contents. This does not verify restoration. Include the tag and time in the backup inventory. Move dumps off-host using encrypted storage, restrict access and define retention. Independently protect the original `keys.env` and any `https.env`. There is no Cloud copy of these keys. A fresh keyring cannot decrypt old secrets.

Practice the following on a clean host. Check out the same version before copying any data. Use the matching file from your secure backup. Keep the restored server private while validating it.

```sh
git clone --branch v0.1.0 --depth 1 https://github.com/payrako/self-hosted.git
cd self-hosted
install -d -m 700 .self-hosted
install -m 600 /secure/keys.env .self-hosted/keys.env
./payrako restore /secure/payrako.dump
./payrako up
./payrako check
```

The restore command refuses an existing database volume. On failure, inspect the error and use a clean host for another rehearsal. Never delete an existing volume to work around a failed start. Validate account access, merchant configuration and a known simulated transaction. Restore HTTPS settings only after you have stopped the old host and checked DNS. Avoid two active writers.

## Upgrade and rollback

Read release notes and [migration compatibility](../COMPATIBILITY.md). Take an off-host backup, confirm a restore and record the running tag with `git describe --tags --always`. During a maintenance window, stop writers and select the new reviewed tag.

```sh
./payrako backup
./payrako stop
git fetch origin --tags
git switch --detach "$NEW_RELEASE_TAG"
./payrako up
./payrako check
```

Set `NEW_RELEASE_TAG` to the reviewed tag before running these commands. If the new version fails, stop it. Only resume the previous version against a compatible schema. Otherwise restore the old release, original secrets and pre-upgrade dump on a new host. Preserve the failed volume for investigation. Do not replay payment requests as part of rollback.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Docker reports access denied | Verify the Docker service, the operator’s access and `docker compose version`. Keep the daemon socket private. |
| Download or checksum failure | Check disk space and outbound HTTPS to GitHub and Docker Hub. Retry from the pinned tag. Never skip verification. Use `./payrako build` for a source build. |
| Console unreachable | Check `./payrako status` and `./payrako check`. Keep the SSH session open. In private mode use the exact 127.0.0.1 URLs and ports. |
| Code not received | In private mode request another code, then run `./payrako code` with the same address. In HTTPS mode check sender verification and outbound TCP 465. |
| Certificate pending | Confirm DNS, check for competing listeners on TCP 80/443 and inspect gateway logs. Avoid repeatedly recreating the certificate volume. |
| Lock after an interrupted command | Confirm no installer or backup process is running on the host. Remove only the empty lock directory with `rmdir .self-hosted/lock`. |
| Missing keys, missing volume or migration drift | Stop the stack. Recover matching files and data. Do not edit committed SQL, migration hashes or the keyring. |

Inspect logs with `./payrako logs`, or use `docker logs --tail 50 payrako-self-hosted-api-1`. Redact personal data before sharing. Never paste full Compose output, secrets, checkout links or database dumps into an issue.

### Docker has exhausted its default address pools

If `./payrako up` reports `all predefined address pools have been fully subnetted` on a host with many projects, check existing Docker networks, local routes and VPN ranges. Do not prune networks. On the **first install only**, if the project network does not yet exist, select an unused private subnet with enough addresses. Replace the example range below before running these commands. Docker will also reject overlapping Docker networks.

```sh
docker network create --driver bridge --subnet 10.234.247.0/28 \
  --label com.docker.compose.project=payrako-self-hosted \
  --label com.docker.compose.network=default payrako-self-hosted_default
./payrako up
```

This creates the network for this Compose project only. Do not use the command to replace an existing project network. The normal installation uses Docker’s automatic allocation.

## Live payments

The distribution contains the real connector implementations. The supplied installer deliberately starts the sandbox service and leaves all live processors offline. Changing the DNS name or using SMTP does not admit a merchant. Do not expose the development live overlay publicly.

For a separately reviewed deployment, read the [merchant API runbook](https://github.com/payrako/self-hosted-core/blob/main/docs/MERCHANT-API.md), [routing guide](https://github.com/payrako/self-hosted-core/blob/main/docs/LIVE-ROUTING.md) and [provider webhook guide](https://github.com/payrako/self-hosted-core/blob/main/docs/LIVE-WEBHOOKS.md). Plan separate service identities, keyrings, database privileges, merchant approvals, MFA, provider configuration, recovery testing and audit procedures. Each merchant uses its own PSP account. This release makes no compliance certification claim.

## Maintaining a release

Update public component commit IDs in `release.json` and raise the semantic version. Test the revisions with the manual integration workflow. Create a GitHub draft for that version, run **Package VPS images** from main and inspect both architecture jobs. The workflow only attaches images to a draft. It uses public component sources and the current repository token. Run `node vps/manifest.mjs` from an authenticated maintainer checkout, review the six checksums, test both images and commit the final manifest. Tag the final commit and publish the draft. Run **VPS installation** again against the public assets. Never overwrite a released archive.
