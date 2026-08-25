# Contributing

## Development setup

Use Node.js 20 or newer.

```bash
npm ci
npm run typecheck
npm test -- --runInBand
npm run build
npm run verify:package
```

Tests must not require live YouTube credentials unless they are explicitly
opted into through the integration-test environment. Never commit OAuth tokens,
client secrets, private media, or generated token-storage directories.

## Pull requests

Keep each pull request focused on one observable behavior. Describe the user or
security impact, compatibility considerations, and exact validation commands.
Add tests for normal and failure paths. Changes to HTTP exposure, OAuth storage,
retry behavior, package exports, or upload policy require adversarial coverage.

Use Conventional Commit-style subjects where practical, for example
`fix: reject unauthenticated remote HTTP requests`.
