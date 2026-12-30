# Security policy

## Supported versions

Security fixes are applied to the latest release on the `main` branch.

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Instead, use GitHub’s private vulnerability reporting (**Security → Report a vulnerability**) on this repository. Include a description, steps to reproduce, and the potential impact. We aim to respond within 7 days.

## How SIAMANG handles secrets

- SIAMANG ships without API keys. Keys you enter are stored in your browser profile (`localStorage`) or, in the desktop app, in the Electron profile on your computer.
- Keys are sent only to the provider base URLs you configure, either directly or through the same-origin `/api-relay` helper, which forwards a fixed allow-list of headers and does not log or store requests.
- Request scripts run inside the app with access to the current provider’s API key. Only install scripts you trust.
- `/upload-temp` uploads files to a public temporary host for about one hour when a provider requires a public input URL. Avoid it for confidential media or replace it with your own storage.
- The desktop app’s optional configuration backup writes your settings (including API keys) to a local file on your computer only.
