# Payrako Self-Hosted

Run the Payrako API, worker, dashboard and checkout on your own infrastructure. The default environment simulates payments without PSP credentials. The [managed service](https://payrako.com/) is optional.

## Quick start

The [development guide](docs/development.md) covers the loopback sandbox and the test suite. The [release manifest](release.json) pins the API, web apps and SDK.

| Component | Source |
|---|---|
| API and worker | [Core](https://github.com/payrako/self-hosted-core) |
| Merchant console | [Dashboard](https://github.com/payrako/self-hosted-dashboard) |
| Customer payments | [Checkout](https://github.com/payrako/self-hosted-checkout) |
| JavaScript integration | [Server SDK](https://github.com/payrako/self-hosted-sdk-js) |

[Apache-2.0](LICENSE) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)
