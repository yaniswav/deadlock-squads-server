#!/bin/sh
# Downloads what a Squads server needs into ./deadlock-squads (or $1) and prints the next steps.
# It installs nothing system-wide, needs no root, and starts nothing: you read .env, then run Docker yourself.
#   curl -fsSLO https://raw.githubusercontent.com/yaniswav/deadlock-squads-server/main/install.sh
#   sh install.sh
set -eu

REF=${SQUADS_REF:-main}
BASE="https://raw.githubusercontent.com/yaniswav/deadlock-squads-server/$REF"
DIR=${1:-deadlock-squads}

command -v curl >/dev/null || { echo "curl is required" >&2; exit 1; }
if [ -e "$DIR/.env" ]; then
  echo "$DIR/.env already exists: nothing changed. Delete it first to start over." >&2
  exit 1
fi

mkdir -p "$DIR/examples"
curl -fsSL "$BASE/compose.yaml" -o "$DIR/compose.yaml"
curl -fsSL "$BASE/examples/Caddyfile" -o "$DIR/examples/Caddyfile"
curl -fsSL "$BASE/examples/.env.example" -o "$DIR/.env"
chmod 600 "$DIR/.env"

cat <<EOF

Downloaded into $DIR/. Next steps:

  1. Point a domain name (DNS A/AAAA record) at this machine and open ports 80 and 443.
  2. Edit $DIR/.env:
       SYNC_DOMAIN        your domain, e.g. sync.example.com
       PUBLIC_URL         https://<that domain>
       ALLOWED_STEAM_IDS  your SteamID64 and your friends' (17 digits, comma-separated).
                          Required: with the default strict mode nobody else can sign in.
                          Find yours at https://steamid.io
  3. Start it:
       cd $DIR && docker compose up -d
  4. Check it: curl https://<your domain>/health   ->  {"status":"ok"}

Then paste https://<your domain> in the Squads page of Deadlock Mod Manager.
EOF
