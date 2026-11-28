# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue.

Use GitHub's private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**.

Include what you found, how to reproduce it, what an attacker could do with it, and the commit or image you tested. The maintainer aims to answer within a week. Once a fix is released, the advisory is published, with credit if you want it.

## Supported versions

Only the latest commit on `main` is supported. Operators should update as described in [docs/HOSTING.md](docs/HOSTING.md#updating).

## Scope

In scope:

- The server code in `src/`: sign-in, session tokens, invite codes, access modes, rate limits, input validation, data exposure between users or squads.
- The `Dockerfile`, `compose.yaml` and the files in `examples/`, when used as documented.

Out of scope:

- The Deadlock Mod Manager client, including the Squads fork. Report those to their own repositories.
- Steam, Valve, the mod catalog, Caddy, nginx, Docker and Bun themselves.
- Problems that need an operator to misconfigure their server against the documentation, for example `TRUSTED_PROXY=true` with the server reachable directly.
- Missing rate limits on a self-hosted server in `strict` mode, where every user is listed by the operator. They are known and listed in the hosting guide's public-server checklist.

## How the server protects users

- Sign-in uses Steam OpenID, and the server confirms every assertion with Steam.
- Session tokens and invite codes are random and stored only as SHA-256 hashes.
- The server stores catalog mod ids and file names, never files, download links or Steam credentials.

See the [security checklist](docs/HOSTING.md#7-security-checklist) for operators.
