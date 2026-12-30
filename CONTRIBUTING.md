# Contributing to SIAMANG

Thanks for your interest in improving SIAMANG! Bug reports, feature ideas, translations, and pull requests are all welcome.

## Getting started

1. Fork the repository and clone your fork.
2. Install dependencies: `npm install --legacy-peer-deps` (Node.js 20+).
3. Start the dev server: `npm run dev`.
4. Create a branch for your change: `git checkout -b feat/short-description`.

## Before opening a pull request

```bash
npm run typecheck
npm test
npm run format:check
```

- Keep pull requests focused: one feature or fix per PR.
- Add or update tests in `src/__tests__/` when you change request scripts, model rules, or Director logic.
- Write code comments, commit messages, and documentation in US English.
- Never commit API keys, tokens, personal data, or generated media you do not have the rights to share.

## Translations

User-facing strings live in `src/i18n/locales/`. `en-US.ts` is the reference locale: add new keys there first, then to the other locales (a best-effort translation is fine; mark uncertain ones in the PR description).

## Adding a provider or model

- Prefer a **request script** (see [docs/PROVIDERS.md](docs/PROVIDERS.md)) over changes to the core API clients.
- Model capabilities (sizes, durations, references, lip sync) go in `src/lib/models/model-capabilities-data.ts`; keep entries factual and based on the provider’s public documentation.

## Reporting bugs

Open an issue with steps to reproduce, what you expected, what happened, your browser/OS, and whether you use the web, PWA, or desktop version. Remove API keys and private URLs from logs and screenshots.

## Code of conduct

Be respectful and constructive. Harassment or discrimination of any kind is not tolerated.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
