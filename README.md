# Payrako Self-Hosted

**Run your own payment orchestrator on a Linux VPS.** One installation brings up the merchant dashboard, checkout, API, worker and PostgreSQL. Route a simulated payment, inspect its status and try a refund without a processor account.

[Guide en français](docs/fr.md) · [Latest release](https://github.com/payrako/self-hosted/releases/latest) · [Operations](docs/operations.md) · [API](https://github.com/payrako/self-hosted-core/tree/main/contracts/0.1.0) · [Payrako Cloud](https://payrako.com/)

> [!IMPORTANT]
> **The VPS installer starts in Sandbox.** It creates personal accounts and keeps the services on loopback. You can opt into HTTPS and SMTP. The included live connector code requires separate review and operator setup before accepting money. This installer never grants live access.

## Quick start

Use a fresh Linux host with an x86-64 or ARM64 CPU, [Docker Engine 28+ and the Compose plugin](https://docs.docker.com/engine/install/), Bash, Git, OpenSSL, curl, jq and sha256sum. We recommend starting with 2 vCPUs, 4 GB RAM and 15 GB free disk for a small sandbox. Use an account with Docker access. One installation per Docker daemon.

On Debian or Ubuntu with Docker installed, get the remaining tools.

```sh
sudo apt-get update
sudo apt-get install -y git curl openssl jq ca-certificates coreutils
docker version
docker compose version
```

**1. Start the stack on the VPS.**

```sh
git clone --branch v0.1.0 --depth 1 https://github.com/payrako/self-hosted.git
cd self-hosted
./payrako up
```

This fetches the three application images for your CPU, checks each download against [release.json](release.json), generates local secrets once, applies database migrations, then checks all three endpoints. No GitHub login, Node installation, Cloud account or PSP key is needed. Keep the generated `.self-hosted/keys.env` in a separate encrypted backup.

**2. On your own computer**, replace `user@vps` with your SSH address. Keep this connection open.

```sh
ssh -N -o ExitOnForwardFailure=yes \
  -L 14601:127.0.0.1:14601 \
  -L 14602:127.0.0.1:14602 \
  -L 14600:127.0.0.1:14600 user@vps
```

**3. Create your account.** Open [the console](http://127.0.0.1:14601/?signup=1&lang=en), enter a test address such as `operator@example.org` and request a code. In a second SSH session on the VPS, run the following command and enter the same address when prompted.

```sh
cd self-hosted
./payrako code
```

Use the eight-digit code in the console, choose your password and create a workspace and merchant. Only trusted operators should have shell access. Use SMTP for a shared installation.

**4. Test your first route.** In **Payments**, create a sandbox payment for €49, choose the customer action scenario and open the checkout link. Confirm it, then inspect the operation in the dashboard. Try a refund. In **Developers**, create a test API key with only the permissions your server needs. See the [Node SDK](https://github.com/payrako/self-hosted-sdk-js) for server integrations.

| Service | Private address | Optional HTTPS |
| --- | --- | --- |
| Dashboard | [127.0.0.1:14601](http://127.0.0.1:14601/) | app.your-domain |
| Checkout | [127.0.0.1:14602](http://127.0.0.1:14602/) | checkout.your-domain |
| API health | [127.0.0.1:14600/health](http://127.0.0.1:14600/health) | api.your-domain/health |

## Operate your instance

| Task | Command |
| --- | --- |
| Inspect containers | `./payrako status` |
| Check URLs, API restrictions and migrations | `./payrako check` |
| Create a PostgreSQL dump | `./payrako backup` |
| Stop without deleting data | `./payrako stop` |
| Start or resume | `./payrako up` |
| Compile the exact pinned public sources locally | `./payrako build` followed by `./payrako up` |

Read the [operator guide](docs/operations.md) before configuring **HTTPS, SMTP, backups, restores or upgrades**. It includes common failure modes. Use [the separate development guide](docs/development.md) for fixture-based testing. Running the development Compose stack directly starts a different project.

## How the pieces fit

```mermaid
flowchart LR
  Client --> Gateway[Caddy]
  Gateway --> Console[Dashboard]
  Gateway --> Checkout
  Gateway -->|Sandbox operations| API
  Console --> API
  Checkout --> API
  API --> DB[(PostgreSQL)]
  Worker --> DB
  Worker --> Receiver[Local event receiver]
```

| Public source | Responsibility |
| --- | --- |
| [Self-Hosted](https://github.com/payrako/self-hosted) | Installer, Compose profiles, operator guide and release manifest |
| [Core](https://github.com/payrako/self-hosted-core) | NestJS API, payment engine, connectors, worker and SQL migrations |
| [Dashboard](https://github.com/payrako/self-hosted-dashboard) | Merchant console, routing and reporting |
| [Checkout](https://github.com/payrako/self-hosted-checkout) | Payer-facing checkout on a separate origin |
| [SDK](https://github.com/payrako/self-hosted-sdk-js) | Node.js and TypeScript client |

The web apps include the versioned UI package. All five repositories are independently accessible. The managed infrastructure is separate. See [version compatibility](COMPATIBILITY.md), [contributing](CONTRIBUTING.md) and [private vulnerability reporting](SECURITY.md).

**License** — [Apache-2.0](LICENSE). Third-party components and brands retain their own terms.
