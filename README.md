# Deadlock Squads server

A small self-hosted server that lets a group of friends see which Deadlock skins each of them runs, and get the same ones in one click.

## What it is

Squads is a feature of a fork of [Deadlock Mod Manager](https://github.com/deadlock-mod-manager/deadlock-mod-manager). Friends join a squad, the manager publishes the list of skins each member has active, and everyone can see who is online or in game. This repository is the server side: one Bun process, one SQLite file, no external database.

Why a separate server? The skins list is small and personal, and a group of friends should be able to run it themselves on any cheap machine, without depending on anyone else's infrastructure.

## How it works

```mermaid
flowchart LR
    M["Deadlock Mod Manager<br/>(Squads fork)"] -- "HTTPS + bearer token:<br/>squads, loadout, status" --> S["Squads server<br/>Bun + SQLite"]
    M -- "opens the browser<br/>for sign-in" --> ST["Steam OpenID<br/>steamcommunity.com"]
    ST -- "redirects back with<br/>a signed assertion" --> S
    S -- "asks Steam to<br/>confirm it" --> ST
    M -- "downloads mods by<br/>catalog id" --> C["Mod catalog"]
```

1. The manager asks the server to start a sign-in and opens the browser on Steam.
2. Steam sends the browser back to the server, which asks Steam to confirm the sign-in, then hands the manager a session token.
3. The manager publishes its active skins (catalog mod ids and file names) and reads the squads it belongs to.
4. When you want a friend's skins, your manager downloads them from the mod catalog itself. The server never serves files or links.

### What the server stores

- Steam IDs (SteamID64) of people who signed in, and the display name they chose.
- Whether each account lets friends see that it uses Squads. It is off for a new account; accounts recorded by version 1.0.0 or earlier, which turned it on for everyone, keep it on until the player switches it off, because the server cannot tell who chose it. Only accounts with it on show up when a friend's manager looks up which of their Steam friends use the server.
- Squads, their members, and invite codes (hashed).
- Each member's active skins: catalog mod ids, submission type, selected file names and, for archives holding several VPKs, the paths of the ticked VPKs inside them, at most 12 KB per person.
- Squad picks: the catalog mod ids members recommend to their squad, who added each one, its optional note (free text, up to 140 characters), and which members sharing skins in that squad have it enabled.
- Friend invitations: the squad, the Steam ID of the invited account and of the owner who sent it, and when it expires or was declined or revoked. The invited account does not have to have signed in, so these can be Steam IDs of people who never used the server. Invitations are deleted once they expire, 7 days after being sent.
- Online and in-game status (game phase and hero), main heroes, and when each person was last seen.
- Session tokens, hashed.

### What it never stores

- Mod files, download links or file paths on your disk.
- Steam passwords or any Steam credential. Sign-in goes through Steam OpenID.
- Anything from your game install other than the list above.

## Deploy in 5 minutes

You need a Linux machine with Docker, a domain name pointing to it, and ports 80 and 443 open. Then:

```sh
curl -fsSLO https://raw.githubusercontent.com/yaniswav/deadlock-squads-server/main/install.sh
sh install.sh                 # downloads compose.yaml, the Caddyfile and .env into ./deadlock-squads
nano deadlock-squads/.env     # set SYNC_DOMAIN, PUBLIC_URL and ALLOWED_STEAM_IDS (your SteamID64 and your friends')
cd deadlock-squads && docker compose up -d
```

`install.sh` only downloads those three files and prints the next steps; read it first if you like. It needs no root and changes nothing else on the machine. Docker pulls the published image from `ghcr.io/yaniswav/deadlock-squads-server`; set `SQUADS_VERSION` in `.env` to pin another release.

To build the image yourself instead, clone the repository and use `--build`:

```sh
git clone https://github.com/yaniswav/deadlock-squads-server && cd deadlock-squads-server
cp examples/.env.example .env && nano .env
docker compose up -d --build
```

Caddy obtains the HTTPS certificate on its own. Check it with `curl https://sync.example.com/health` (replace with your domain); it answers `{"status":"ok"}`.

The full walkthrough, from a fresh Ubuntu machine to a working squad, with an nginx variant, a no-Docker variant, backups and troubleshooting, is in [docs/HOSTING.md](docs/HOSTING.md).

## Connect a manager

1. In Deadlock Mod Manager (Squads fork), open **Squads**.
2. Paste your server address (`https://sync.example.com`) or an invite link (`https://sync.example.com/join/<code>`) and click **Continue**.
3. Sign in with Steam in the browser, then come back to the app.
4. Create a squad and send the invite link to your friends.

## Configuration

Settings are environment variables. The server refuses to start when one is invalid and says which one.

| Variable            | Default          | Meaning                                                                                                                                   |
| ------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`        | none, required   | Public address, for example `https://sync.example.com`. Origin only: no path, query or credentials. `http` only for `localhost`/`127.0.0.1`. |
| `ACCESS_MODE`       | `closed`         | `strict`, `closed` or `open`. See below.                                                                                                  |
| `ALLOWED_STEAM_IDS` | empty            | Comma-separated SteamID64 values (17 digits each). Any other value stops the server at start.                                            |
| `TRUSTED_PROXY`     | `false`          | `true` only when exactly one reverse proxy in front of the server appends the client address to `X-Forwarded-For`.                       |
| `BUG_REPORT_WEBHOOK_URL` | empty       | Optional Discord webhook URL (`https` only). When set, signed-in players can send bug reports from the Squads tab and the server forwards each one to this webhook. Empty turns bug reports off. |
| `PORT`              | `3010`           | Port the server listens on.                                                                                                               |
| `DB_PATH`           | `./data/sync.db` | Path of the SQLite file. The Docker image sets `/data/sync.db`. The folder is created if missing.                                         |
| `SYNC_DOMAIN`       | none             | Used by the example Caddy setup only, not by the server.                                                                                  |

## Access modes

Everyone signs in with Steam. The mode decides what a signed-in account may do.

- **`strict`**: only the accounts in `ALLOWED_STEAM_IDS` can sign in. Everyone else is turned away, even with an invite. Best for a group of friends, and the recommended start.
- **`closed`**: anyone can sign in, but only listed accounts can create squads and invite to them; an owner later removed from the list keeps the squad but can no longer invite. Others can use the server once they have joined a squad through an invite link or by accepting an invitation; before that they may only join, and list, accept or decline the invitations sent to them.
- **`open`**: anyone with a Steam account can sign in and create squads. Only for a public server you are ready to look after.

## API overview

This table is a map, not a specification. The reference client is the source of truth for the protocol.

| Method | Path                               | Auth   | Purpose                                                       |
| ------ | ---------------------------------- | ------ | ------------------------------------------------------------- |
| GET    | `/health`                          | none   | `{"status":"ok"}`, or 503 `{"status":"degraded"}` when the database stops taking writes |
| GET    | `/info`                            | none   | `{"app":"deadlock-mod-manager-sync","protocol":1,"auth":"steam-openid","bugReports":false}`, used by the manager to recognise a server; a server without `auth` counts as Steam sign-in, and one without `bugReports` has bug reports off |
| GET    | `/join/:code`                      | none   | Invite landing page that opens the manager                    |
| POST   | `/auth/login/start`                | none   | Start a Steam sign-in, returns the URL to open                |
| GET    | `/auth/steam/begin`                | none   | Redirect to Steam                                             |
| GET    | `/auth/steam/callback`             | none   | Steam returns here; the server confirms the sign-in with Steam |
| POST   | `/auth/login/exchange`             | none   | Trade the one-time sign-in code for a session token           |
| POST   | `/auth/logout`                     | bearer | Revoke the current token                                      |
| GET    | `/v1/me`                           | bearer | Read your own settings (whether friends can see you use Squads) |
| PUT    | `/v1/me`                           | bearer | Set display name, main heroes and their priority, or whether friends can see you use Squads |
| PUT    | `/v1/me/status`                    | bearer | Report in-game status                                         |
| GET    | `/v1/loadout`                      | bearer | Read your own published skins                                 |
| PUT    | `/v1/loadout`                      | bearer | Publish your active skins (replaces the whole list)           |
| GET    | `/v1/squads`                       | bearer | List your squads with members and their skins                 |
| POST   | `/v1/squads`                       | bearer | Create a squad and its first invite                           |
| POST   | `/v1/squads/join`                  | bearer | Join with an invite code                                      |
| POST   | `/v1/squads/:id/invites`           | bearer | Create another invite (owner)                                 |
| POST   | `/v1/squads/:id/leave`             | bearer | Leave a squad                                                 |
| DELETE | `/v1/squads/:id`                   | bearer | Delete a squad (owner)                                        |
| DELETE | `/v1/squads/:id/members/:steamId`  | bearer | Remove a member (owner)                                       |
| PATCH  | `/v1/squads/:id/me`                | bearer | Turn sharing your skins in that squad on or off               |
| POST   | `/v1/squads/:id/picks`             | bearer | Recommend a catalog mod to the squad, with an optional note   |
| PUT    | `/v1/squads/:id/picks/uses`        | bearer | Report which of the squad's picks you have enabled (replaces the whole set) |
| PATCH  | `/v1/squads/:id/picks/:remoteId`   | bearer | Edit a pick's note (the member who added it, or the owner)    |
| DELETE | `/v1/squads/:id/picks/:remoteId`   | bearer | Remove a pick (the member who added it, or the owner)         |
| POST   | `/v1/squads/:id/invitations`       | bearer | Invite Steam accounts to the squad (owner)                    |
| DELETE | `/v1/squads/:id/invitations/:steamId` | bearer | Revoke an invitation (owner)                               |
| GET    | `/v1/invitations`                  | bearer | List the invitations sent to you                              |
| POST   | `/v1/invitations/:squadId/accept`  | bearer | Accept an invitation and join the squad                       |
| DELETE | `/v1/invitations/:squadId`         | bearer | Decline an invitation                                         |
| POST   | `/v1/users/lookup`                 | bearer | Find which of up to 100 Steam IDs use this server and let friends see it (accounts the server lists) |
| POST   | `/v1/bug-reports`                  | bearer | Forward a bug report (description, recent Squads log lines, app version, OS) to `BUG_REPORT_WEBHOOK_URL` as a Discord message with a `report.txt` attachment; answers `202` with a report id. Nothing is stored, the report text is not logged and the Steam ID is not forwarded. `404` when the webhook is unset, `502` when Discord does not accept the message |

## Limits

| What                                  | Limit                                         |
| ------------------------------------- | --------------------------------------------- |
| Published skins list                  | 12 KB, 64 heroes, 50 mods per hero            |
| Squads an account can be in           | 8                                             |
| Members per squad                     | 20                                            |
| Live invites per squad                | 10                                            |
| Pending friend invitations per squad  | 20, each valid 7 days                         |
| Invitations listed for an account     | 50, oldest first                              |
| Invited Steam accounts                | 40 per hour per account                       |
| Picks per squad                       | 30, notes up to 140 characters                |
| Pick additions                        | 10 per 10 minutes per account                 |
| Pick note edits                       | 10 per 10 minutes per account                 |
| Pick use reports                      | 30 per 10 minutes per account and squad       |
| Sessions per account                  | 10, each valid 30 days and renewed when used  |
| Sign-in starts                        | 30 per 15 minutes per client address          |
| Failed sign-ins                       | 10 per 15 minutes per client address          |
| Sign-ins in progress                  | 10 per client address, 100 per IPv6 `/48`, 10,000 in total |
| Failed invite joins                   | 10 per 15 minutes per account                 |
| Profile updates                       | 20 per 10 minutes per account                 |
| Visibility switches (`discoverable` alone) | 20 per 10 minutes per account, counted apart from profile updates |
| Squads user lookups                   | 100 ids per request; 20 requests and 300 ids per hour per account; 500 ids per hour per client address |
| Bug reports                           | 3 per hour per account, 5 per hour per client address, 30 per hour in total |
| Status updates                        | 12 per minute per account                     |
| Skin publishes                        | 60 per 10 minutes per account                 |
| Request body                          | 4 KB on `/auth`, 24 KB on `/v1`               |

An IPv6 client counts as its whole `/64`. Rate limit counters live in memory and reset when the server restarts.

Sign-in requests (`POST /auth/...`) must be sent as `application/json`; anything else gets a 415 JSON error, so a page in the player's browser cannot spend their sign-in limits. A Steam callback that fails its checks ends that sign-in instead of counting against the visitor's address. One rejection by Steam keeps the sign-in, since a replayed callback is rejected too; the third ends it.

A temporary squad past its end time is treated as gone at once, before the cleanup deletes it.

## Security notes

- Sign-in uses Steam OpenID, and every assertion is confirmed with Steam. The server has no passwords.
- Session tokens and invite codes are random and stored only as SHA-256 hashes. A copy of the database does not let anyone sign in.
- `TRUSTED_PROXY=true` makes the server believe the last `X-Forwarded-For` entry. Set it only behind your own single proxy, never when the server is reachable directly.
- `/join/` and `/auth/` URLs carry invite codes and sign-in data. The nginx example turns access logs off for them and keeps only critical entries in their error log, because nginx writes the request line, query string included, into error entries; Caddy does not log requests by default.
- The operator can see Steam IDs, display names, squads and members, each member's active skins, squad picks with their notes and who uses them, friend invitations, last-seen times and in-game status. See [SECURITY.md](SECURITY.md) to report a problem.

## Hosting and backups

All state is one SQLite file in the `/data` volume. Back it up with `sqlite3 .backup` from a helper container, updates are `git pull` and `docker compose up -d --build`, and migrations run at startup. Measured footprint on one machine: an image of about 81 MiB compressed and about 23 MiB of RAM at idle. Details, exact commands and more measurements are in [docs/HOSTING.md](docs/HOSTING.md).

## Development

```sh
bun install
bun test             # 123 tests
bun run check-types
bun run lint
bun run format
PUBLIC_URL=http://localhost:3010 bun run dev
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Reference client

[Deadlock Mod Manager with Squads (fork)](https://github.com/yaniswav/deadlock-mod-manager).

This project is not affiliated with or endorsed by the Deadlock Mod Manager project or Valve. Deadlock is a trademark of Valve Corporation.

## License

GPL-3.0-only. See [LICENSE](LICENSE).

This server was first written inside a fork of [Deadlock Mod Manager](https://github.com/deadlock-mod-manager/deadlock-mod-manager), which is licensed under GPL-3.0. Its protocol schemas (`src/protocol/`) and error classes (`src/errors.ts`) derive from that project's shared packages.
