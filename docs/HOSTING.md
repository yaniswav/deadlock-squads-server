# Hosting guide

This guide takes you from nothing to a working Squads server that your friends can use. Pick one path:

- **Path A**: a fresh Ubuntu machine with Docker and Caddy. Caddy gets the HTTPS certificate by itself. Start here if you are unsure.
- **Path B**: a machine that already runs nginx.
- **Path C**: no Docker, the server runs with Bun under systemd.

All three end with the same checks, and the rest of the guide (access modes, connecting a manager, operations, security, troubleshooting) applies to all of them.

Commands use `sync.example.com` as the domain. Replace it with yours everywhere.

## 1. Prerequisites

- A Linux machine reachable from the internet. Any small VPS works; the server needs very little (see [Resources](#resources)). These steps use Ubuntu 24.04.
- A domain or subdomain you control, for example `sync.example.com`.
- Ports 80 and 443 open to the internet (80 is used for the certificate challenge and the HTTP to HTTPS redirect).
- Outbound HTTPS to `steamcommunity.com`. The server asks Steam to confirm every sign-in.
- A correct system clock. Steam sign-ins older than 5 minutes are refused, so keep NTP on (it is on by default on Ubuntu).
- The SteamID64 of every friend you want to let in (see [Find a SteamID64](#find-a-steamid64)).

HTTPS is required. Steam sends the browser back to `PUBLIC_URL`, and the server only accepts `https` addresses, except `http://localhost` and `http://127.0.0.1` for testing on your own machine.

## 2. Path A: fresh VPS with Docker and Caddy

### 2.1 Install Docker

Log in to the machine over SSH, then:

```sh
sudo apt-get update && sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
```

Log out and back in so the group change applies, then check:

```sh
docker version
docker compose version
```

If you use the `ufw` firewall, open the web ports (and keep SSH open):

```sh
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
```

Your hosting provider may also have its own firewall in its web console. Open 80 and 443 there too.

### 2.2 Point a DNS record at the machine

At your DNS provider, create an `A` record (and an `AAAA` record if the machine has IPv6) for `sync.example.com` with the machine's public address. Wait until it resolves:

```sh
getent hosts sync.example.com
```

It must print your machine's address before you continue, otherwise Caddy cannot get a certificate.

### 2.3 Get the code and configure it

```sh
git clone https://github.com/yaniswav/deadlock-squads-server deadlock-squads-server
cd deadlock-squads-server
cp examples/.env.example .env
nano .env
```

Set these values in `.env`:

| Setting             | What to put                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `SYNC_DOMAIN`       | Your domain, for example `sync.example.com`. Caddy uses it to request the certificate.          |
| `PUBLIC_URL`        | `https://` followed by the same domain, with no path and no trailing slash.                      |
| `ACCESS_MODE`       | `strict` for a first deployment. See [Access modes](#4-access-modes).                            |
| `ALLOWED_STEAM_IDS` | Your SteamID64 and your friends', separated by commas, no spaces needed.                         |
| `TRUSTED_PROXY`     | `true`. Caddy is the single proxy in front of the server and appends the real client address.  |
| `BUG_REPORT_WEBHOOK_URL` | Optional. A Discord webhook URL (`https`) that receives bug reports players send from the Squads tab. The server stores nothing. Leave empty to turn bug reports off. |

Example:

```ini
SYNC_DOMAIN=sync.example.com
PUBLIC_URL=https://sync.example.com
ACCESS_MODE=strict
ALLOWED_STEAM_IDS=76561198000000000,76561198000000001
TRUSTED_PROXY=true
```

Keep the file private: `chmod 600 .env`.

#### Find a SteamID64

A SteamID64 is 17 digits and starts with `7656119`.

- If the Steam profile URL looks like `https://steamcommunity.com/profiles/76561198000000000`, the number at the end is the SteamID64.
- If it is a custom URL such as `https://steamcommunity.com/id/somename`, paste that URL into a lookup site such as [steamid.io](https://steamid.io) and copy the `steamID64` value.
- In the Steam client: click your name, then **Profile**, right-click the page and **Copy Page URL**.

A value that is not exactly 17 digits stops the server at start, with a message naming `ALLOWED_STEAM_IDS`.

### 2.4 Start it

```sh
docker compose up -d --build
```

The first build takes a minute or two. Caddy then requests a certificate, which usually takes a few seconds. Watch it:

```sh
docker compose ps
docker compose logs -f
```

The `sync` service turns `healthy` within about 30 seconds. Press Ctrl+C to stop following the logs; the services keep running.

### 2.5 Verify

Run these from any machine, including your own computer:

```sh
curl https://sync.example.com/health
curl https://sync.example.com/info
curl -s -o /dev/null -w '%{http_code}\n' https://sync.example.com/v1/squads
```

What each answer means:

| Command        | Expected answer                                     | Meaning                                                                                       |
| -------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `/health`      | `{"status":"ok"}`                                   | The server runs and its database takes writes.                                                |
| `/health`      | `{"status":"degraded"}` with status 503             | The server runs but cannot write to its database (disk full or read-only). Reads still work. |
| `/info`        | `{"app":"deadlock-mod-manager-sync","protocol":1,"auth":"steam-openid","bugReports":false}` | This is a Squads server speaking protocol 1, with Steam sign-in; `bugReports` is `true` when `BUG_REPORT_WEBHOOK_URL` is set. The manager checks `app` and `protocol`. |
| `/v1/squads`   | `401`                                               | Authentication is enforced, as it should be without a token.                                  |

If `curl` complains about the certificate or cannot connect, see [Troubleshooting](#8-troubleshooting).

You are done with path A. Continue with [Connecting a manager](#5-connecting-a-manager).

## 3. Other ways to run it

### 3.1 Path B: behind an existing nginx

Use this when nginx already serves other sites on the machine and owns ports 80 and 443.

1. Install Docker as in [2.1](#21-install-docker) and create the DNS record as in [2.2](#22-point-a-dns-record-at-the-machine).
2. Clone the repository and create `.env` as in [2.3](#23-get-the-code-and-configure-it). `SYNC_DOMAIN` is not used here. Keep `TRUSTED_PROXY=true`: nginx is the single proxy and appends the client address.
3. Start only the server, bound to `127.0.0.1:3010` so nothing but nginx can reach it:

   ```sh
   docker compose -f examples/compose.nginx.yaml up -d --build
   curl http://127.0.0.1:3010/health
   ```

4. Get a certificate, for example with certbot:

   ```sh
   sudo apt-get install -y certbot python3-certbot-nginx
   sudo certbot certonly --nginx -d sync.example.com
   ```

5. Install the site config and reload nginx:

   ```sh
   sed 's/sync.example.com/YOUR_DOMAIN/g' examples/nginx.conf | sudo tee /etc/nginx/sites-available/squads.conf
   sudo ln -s /etc/nginx/sites-available/squads.conf /etc/nginx/sites-enabled/squads.conf
   sudo nginx -t && sudo systemctl reload nginx
   ```

`examples/nginx.conf` follows a few rules worth keeping if you write your own:

- **No access log for `/join/` and `/auth/`, and only critical entries in their error log.** Their paths and query strings carry invite codes and Steam sign-in data, and nginx writes the request line into error entries. The rest of the site is logged normally.
- **`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for`**, so the server sees the real client address for its sign-in rate limits.
- **`client_max_body_size 1m`.** The server itself refuses bodies over 24 KB, so this only stops abuse earlier.
- **Plain ASCII only.** Keep comments and values in the file ASCII so no tool mangles it.
- An HTTP server block that redirects to HTTPS without logging.

Then verify as in [2.5](#25-verify).

### 3.2 Path C: without Docker, with Bun and systemd

The server is a single Bun program. Bun reads the TypeScript directly, there is no build step.

The steps below are written for Ubuntu with systemd. The server itself was run this way locally; the unit file was not tested on a live machine, so check `systemctl status` after starting it.

```sh
# Bun 1.4.4 for all users, in /usr/local/bin/bun
sudo apt-get install -y unzip git
curl -fsSL https://bun.sh/install | sudo env BUN_INSTALL=/usr/local bash -s "bun-v1.4.4"

# A system user whose home is the data folder
sudo useradd --system --home-dir /var/lib/deadlock-squads-server --create-home --shell /usr/sbin/nologin squads

# The code and its dependencies
sudo git clone https://github.com/yaniswav/deadlock-squads-server /opt/deadlock-squads-server
cd /opt/deadlock-squads-server
sudo bun install --frozen-lockfile --production
```

Create the settings file:

```sh
sudo tee /etc/deadlock-squads-server.env > /dev/null <<'EOF'
PUBLIC_URL=https://sync.example.com
ACCESS_MODE=strict
ALLOWED_STEAM_IDS=76561198000000000,76561198000000001
TRUSTED_PROXY=true
PORT=3010
DB_PATH=/var/lib/deadlock-squads-server/sync.db
EOF
sudo chmod 600 /etc/deadlock-squads-server.env
```

Install and start the service:

```sh
sudo cp examples/squads-server.service /etc/systemd/system/squads-server.service
sudo systemctl daemon-reload
sudo systemctl enable --now squads-server
systemctl status squads-server
curl http://127.0.0.1:3010/health
```

The server listens on plain HTTP. Put Caddy or nginx in front of it for HTTPS, pointing at `127.0.0.1:3010`. With a native Caddy, the whole `/etc/caddy/Caddyfile` is:

```caddyfile
sync.example.com {
	reverse_proxy 127.0.0.1:3010
}
```

Logs: `journalctl -u squads-server -f`. To update: `cd /opt/deadlock-squads-server && sudo git pull && sudo bun install --frozen-lockfile --production && sudo systemctl restart squads-server`.

Make sure nothing but the proxy can reach port 3010 (`ufw` denies it by default). If the server is reachable directly, set `TRUSTED_PROXY=false`.

## 4. Access modes

Everyone signs in with Steam. `ACCESS_MODE` decides what a signed-in account may do.

| Mode     | Who can sign in          | Who can create squads    | What an invite does for an unlisted account                           | Use it when                                         |
| -------- | ------------------------ | ------------------------ | --------------------------------------------------------------------- | --------------------------------------------------- |
| `strict` | Only `ALLOWED_STEAM_IDS` | Only `ALLOWED_STEAM_IDS` | Nothing: the account is refused at sign-in, invite or not.            | You host for a known group of friends.              |
| `closed` | Any Steam account        | Only `ALLOWED_STEAM_IDS` | Lets it join that squad, by invite link or by accepting an invitation, then use the server, but not create squads. | You run the squads and want to invite people freely. |
| `open`   | Any Steam account        | Any Steam account        | Joins the squad. Nothing else is restricted.                          | You run a public server and are ready to moderate it. |

For a first deployment, use **`strict`**. It is the smallest exposure, and you can switch later by editing `.env` and running `docker compose up -d` (Compose recreates the container when its settings change).

If `ACCESS_MODE` is not set at all, the server defaults to `closed`.

When the owner of a squad leaves, the longest-standing member who may create squads becomes the owner. If nobody left qualifies, the squad is deleted.

## 5. Connecting a manager

The reference client is [Deadlock Mod Manager with Squads](https://github.com/yaniswav/deadlock-mod-manager) (fork).

1. Open the manager and go to **Squads**.
2. Type or paste the server address, `https://sync.example.com`, and click **Continue**. The manager calls `/info` to check that it is a Squads server.
3. Your browser opens on Steam. Sign in and approve. The page then sends you back to the manager.

### First-squad smoke test

Do this once with two Steam accounts listed in `ALLOWED_STEAM_IDS` (yours and a friend's).

1. **Sign in.** On the first account, connect as above. The Squads page shows you as signed in.
2. **Create a squad.** Give it a name. The manager shows an invite link like `https://sync.example.com/join/<code>`. The first invite is valid for 24 hours.
3. **Share the link.** Send it to your friend.
4. **Join from the second account.** Your friend opens the link (it opens the manager) or pastes it on the Squads page, then signs in with Steam.
5. **Check both sides.** Both accounts appear as members. Each one sees the other's active skins once they have skins enabled, and the online or in-game status updates while the game runs.

If a step fails, the error the manager or the browser shows is listed in [Troubleshooting](#8-troubleshooting).

## 6. Operations

### Updating

Back up first (below), then:

```sh
cd deadlock-squads-server
git pull
docker compose up -d --build
docker compose ps
```

Database migrations run automatically at startup. They are append-only: a shipped migration is never changed, new ones are added after it, so the data volume is kept and upgraded in place. To go back to an older version, restore the backup you took before updating.

### Backups

All state is one SQLite file, `/data/sync.db`, in the `sync-data` volume. With the provided `compose.yaml` the volume is named `deadlock-squads_sync-data` (check with `docker volume ls`). SQLite runs in WAL mode, so `sync.db-wal` and `sync.db-shm` can sit next to it.

Do not copy `sync.db` alone while the server runs. Use SQLite's online backup instead. The server image has no `sqlite3` tool, so run it from a small helper container that mounts the same volume:

```sh
mkdir -p ~/squads-backups
docker run --rm \
  -v deadlock-squads_sync-data:/data \
  -v ~/squads-backups:/backup \
  alpine:3 sh -c 'apk add --no-cache sqlite > /dev/null && sqlite3 /data/sync.db ".backup /backup/sync-$(date +%F).db"'
ls -l ~/squads-backups
```

This is safe while the server is running. To check a backup: `sqlite3 ~/squads-backups/sync-YYYY-MM-DD.db "PRAGMA integrity_check;"` should print `ok` (install `sqlite3` on the host, or use the same helper container).

To back up every night at 04:00, add the `docker run` command above to `crontab -e`:

```cron
0 4 * * * docker run --rm -v deadlock-squads_sync-data:/data -v /home/YOU/squads-backups:/backup alpine:3 sh -c 'apk add --no-cache sqlite > /dev/null && sqlite3 /data/sync.db ".backup /backup/sync-$(date +\%F).db"'
```

Keep a copy off the machine too. The backup contains Steam IDs and display names, so store it as privately as the server itself.

### Restore

```sh
docker compose stop sync
docker run --rm \
  -v deadlock-squads_sync-data:/data \
  -v ~/squads-backups:/backup \
  alpine:3 sh -c 'rm -f /data/sync.db-wal /data/sync.db-shm && cp /backup/sync-YYYY-MM-DD.db /data/sync.db && chown 999:999 /data/sync.db'
docker compose start sync
curl https://sync.example.com/health
```

`999` is the user ID of `appuser`, the non-root account the server runs as. Confirm it on your image with `docker compose run --rm --no-deps --entrypoint id sync`.

For path C, stop the service, copy the backup to `/var/lib/deadlock-squads-server/sync.db`, delete the `-wal` and `-shm` files, `chown squads:squads` it, and start the service.

### Logs

```sh
docker compose logs -f sync
docker compose logs --since 1h caddy
```

The server writes one JSON line per event to standard output: startup settings (no secrets), shutdown, rejected sign-ins, database write failures and unexpected errors. It does not log requests. To cap Docker's log files, add this under the `sync` service in `compose.yaml`:

```yaml
    logging:
      options:
        max-size: "10m"
        max-file: "3"
```

### Resources

The numbers below are measurements on one machine, not guarantees.

| Measurement                                                           | Value                         |
| --------------------------------------------------------------------- | ----------------------------- |
| Image size, this repository (`docker save` piped to gzip)            | about 81 MiB (284 MiB unpacked) |
| Memory right after start, no users                                    | about 23 MiB                  |
| Memory with two real users (earlier build of the same server code)    | about 50 MiB                  |
| RSS with 1000 simulated users in a local load test (same earlier build) | 116 MB                        |

A 192 MiB memory limit leaves plenty of room for a group of friends. `examples/compose.nginx.yaml` sets `mem_limit: 192m`; add the same line under `sync` in `compose.yaml` if you want it. The database grows with the number of members; each published skins list is capped at 12 KB.

### Monitoring

Point any uptime checker (Uptime Kuma, a cron job, your provider's monitor) at `https://sync.example.com/health`. Alert on anything but HTTP 200. A 503 with `{"status":"degraded"}` means the database stopped taking writes, usually a full or read-only disk. The server checks writes at most every 30 seconds. Docker's own health check uses the same endpoint, visible in `docker compose ps`.

A minimal cron check that writes to syslog when the server is down:

```cron
*/5 * * * * curl -fsS -m 10 https://sync.example.com/health > /dev/null || logger -t squads "health check failed"
```

## 7. Security checklist

- **HTTPS only.** Always set `PUBLIC_URL` to an `https://` address and let Caddy or nginx terminate TLS. Never expose port 3010 to the internet.
- **`TRUSTED_PROXY=true` only behind your own single proxy.** The server then trusts the last `X-Forwarded-For` entry for its per-address rate limits. If the server is reachable directly, clients could fake that header, so use `false`. With more than one proxy in a chain, all clients appear as one address. The friend lookup (`POST /v1/users/lookup`) relies on this too: besides its per-account budget it caps looked-up ids per client address, which only works with `TRUSTED_PROXY=true` behind exactly one reverse proxy.
- **Do not log `/join/` and `/auth/`.** Those URLs carry invite codes and Steam sign-in data. The nginx example disables their access log; Caddy does not log requests unless you add a `log` directive.
- **Keep the data volume and backups private.** They contain Steam IDs, display names and squad memberships.
- **Nothing to rotate.** There is no server secret or API key to configure. Session tokens and invite codes are random and stored only as SHA-256 hashes, so a leaked database cannot be used to sign in. Tokens expire after 30 days without use, and each account keeps at most 10.
- **Keep `.env` at mode 600.** It holds no secrets, but it does list your friends' Steam IDs.
- **Use `strict` unless you need more.**

What you, the operator, can see: Steam IDs, display names, which squads exist and who is in them, each member's active skins (catalog mod ids, file names and the paths of VPKs ticked inside archives), each squad's picks with their notes and which members use them, friend invitations (including Steam IDs of invited people who never signed in), when each member was last seen, and whether they are in game, with the game phase and hero. You never see mod files, paths on players' disks, or Steam credentials.

## 8. Troubleshooting

| Symptom                                                                                       | Likely cause and fix                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The `sync` container restarts in a loop                                                       | A setting is invalid. `docker compose logs sync` shows `Configuration error:` and the variable: usually `PUBLIC_URL` (must be `https://domain` with no path) or `ALLOWED_STEAM_IDS` (17 digits each).                                                                                    |
| Caddy cannot get a certificate                                                                | The DNS record does not point to this machine yet, or ports 80/443 are closed in a firewall. Check `getent hosts sync.example.com` and `docker compose logs caddy`.                                                                                                                       |
| The manager says the address is not a sync server, or cannot reach it                         | `curl -v https://sync.example.com/info` from the player's network. A TLS error means the certificate or proxy is wrong; a 502 means the proxy cannot reach the server (container down, wrong port); any other body means the address points to something else.                         |
| Sign-in loops back, or "This sign-in link expired or was already used"                       | `PUBLIC_URL` must be exactly the address players use, over `https`. A proxy that redirects to another host or to `http` breaks the Steam return. Sign-ins also expire after 10 minutes: start again from the manager.                                                                   |
| "This server does not accept your Steam account." (403) in `strict` mode                      | That Steam ID is not in `ALLOWED_STEAM_IDS`. Add it, then `docker compose up -d` to recreate the container with the new value.                                                                                                                                                          |
| "Join a squad with an invite code to use this server" in `closed` mode                       | The account is not listed and is not in a squad yet. Send it an invite link.                                                                                                                                                                                                            |
| "Only accounts listed by this server can create squads"                                       | In `closed` mode only `ALLOWED_STEAM_IDS` can create squads. Add the account or let a listed member create the squad.                                                                                                                                                                  |
| "Steam could not confirm this sign-in"                                                       | The machine's clock is off by more than 5 minutes, or the assertion was tampered with. Check `timedatectl`.                                                                                                                                                                             |
| "Steam did not answer" (502)                                                                  | The server cannot reach `steamcommunity.com` over HTTPS, or Steam is down. Check outbound traffic from the machine.                                                                                                                                                                    |
| 429 "Too many sign-in attempts" or "Too many failed sign-ins from your network"              | Sign-in limits are per client address and reset after 15 minutes (or on restart). If every player hits them together, the server sees the proxy's address: set `TRUSTED_PROXY=true` behind your single proxy.                                                                         |
| 429 "Too many failed attempts" when joining                                                   | Ten wrong invite codes in 15 minutes for that account. Wait, and check the link was copied whole.                                                                                                                                                                                      |
| 409 when creating or joining a squad, or creating an invite                                  | A limit was reached: an account can be in at most 8 squads, a squad has at most 20 members, 10 live invites, 20 pending friend invitations and 30 picks.                                                                                                                                                                                          |
| `/health` returns 503 `{"status":"degraded"}`                                                | The database cannot be written: disk full (`df -h`, `docker system df`) or a read-only filesystem. Free space; the status recovers within 30 seconds.                                                                                                                                  |

## 9. Before opening a public server

`open` mode works, but a public server needs more care than a private one. Check these before you announce it:

- [ ] **Deleting one's data.** There is no route yet for a user to delete their account and data. Users can leave squads and sign out, but their Steam ID, display name and last published skins stay in the database. You would have to handle deletion requests by hand in SQLite.
- [ ] **Rate limits.** Sign-ins, failed joins, profile and status updates and skin publishes are limited (see the README). An account can be in at most 8 squads and its skins list is capped at 12 KB, but creating squads is not rate limited over time. Watch your logs and disk.
- [ ] **Display names, squad names and pick notes.** They are free text (up to 32, 40 and 140 characters). There is no moderation tool; you would act directly in the database.
- [ ] **Privacy notice.** Tell users what the server stores: Steam ID, display name, whether the account lets friends see that it uses Squads (off for new accounts, on for accounts recorded by version 1.0.0 or earlier until the player switches it off), squads and memberships, active skins (catalog mod ids, file names and VPK paths inside archives), squad picks with their notes and who uses them, friend invitations (an invitation stores the invited Steam ID even if that person never signed in, until it expires after 7 days), main heroes, last-seen time and in-game status (phase and hero), hashed session tokens. Explain that a signed-in user can send a list of Steam IDs (their Steam friends) and learn which of them use the server: the answer only includes accounts with that setting on, and a hidden account looks exactly like one the server has never seen. Say who runs the server, where it is hosted, how long you keep data and backups, and how to ask for deletion.
- [ ] **Backups and monitoring** set up as in [Operations](#6-operations).
- [ ] **A way to reach you**, for abuse reports and deletion requests.
