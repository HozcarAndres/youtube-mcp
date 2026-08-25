# Operations and security

## Credential setup

1. Create a Google OAuth client for the YouTube Data API v3.
2. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and the registered
   `GOOGLE_REDIRECT_URI`.
3. Run `node dist/index.js auth url` and complete consent in the browser.
4. Run `node dist/index.js auth exchange` and enter the returned code at the
   prompt. Do not place the code in command-line arguments, logs, chat, or CI.
5. Confirm the local state with `node dist/index.js auth status`.

By default, credentials are stored under the current user's private config
directory. `TOKEN_STORAGE_PATH` may override the directory, but it must remain
private to the service identity. The store rejects symlink token files and, on
POSIX systems, directories or files accessible by group or others. Reads are
descriptor-bound where the platform supports no-follow semantics. Writes use a
same-directory temporary file and atomic rename. Refresh responses are merged
with existing credentials so a partial response cannot erase the refresh token.

`node dist/index.js auth clear` removes the local file. It does not revoke the
grant at Google; use the Google Account security controls when revocation is
required.

## Deployment boundaries

- Run one OS identity and one token directory per YouTube account or tenant.
- Never share `TOKEN_STORAGE_PATH` between production and tests.
- Prefer stdio for local MCP clients. HTTP always requires an independent MCP
  Bearer token; also bind to loopback unless the deployment has explicit network
  controls.
- Do not print access tokens, refresh tokens, authorization codes, request
  authorization headers, or the contents of `tokens.json`.
- Back up OAuth client configuration separately. Avoid backing up live token
  files unless the backup has equivalent encryption and access controls.

## Quota and retries

YouTube quota is charged by operation. Reads are generally cheap, search costs
100 units, caption operations cost 50-450 units, and video upload costs 1600
units. Treat uploads and other writes as non-idempotent: after a timeout, inspect
YouTube before retrying manually because the remote operation may have succeeded.

Rate-limit and transient-server responses on safe reads may be retried with
bounded exponential jitter. A `Retry-After` response must not be retried before
the server-provided delay. Quota-exhaustion responses are operational failures,
not candidates for rapid retry.

## Real-provider smoke test

The provider test performs only `channels.list` with `mine=true` and is skipped
unless explicitly enabled. Use a dedicated test account and a dedicated token
directory:

```bash
YOUTUBE_INTEGRATION_TESTS=1 \
YOUTUBE_TEST_ACCOUNT_CONFIRMED=1 \
TOKEN_STORAGE_PATH=/private/path/to/test-tokens \
npm test -- --runInBand tests/integration/youtube-provider.integration.test.ts
```

The command also requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. It
normally consumes one quota unit. Absence of dedicated credentials is a skipped
external-provider gate, not a passing provider validation.

## Incident response

If token exposure is suspected:

1. Stop the MCP server and isolate logs or hosts that may contain the secret.
2. Revoke the affected Google grant.
3. Remove the local credentials with `auth clear`.
4. Rotate the OAuth client secret if it may also be exposed.
5. Reauthorize, verify the account with a read-only operation, and document the
   exposure window and affected operations.

If the token file is malformed, linked, or has broad POSIX permissions, the
server fails closed. Correct ownership and permissions or clear and reauthorize;
do not replace the failure with an empty credential file.
