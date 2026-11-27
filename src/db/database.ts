import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

/** Append-only: a shipped migration never changes, its index + 1 is its version. */
const migrations: readonly string[] = [
  `
  CREATE TABLE users (
    steam_id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE squads (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_steam_id TEXT NOT NULL REFERENCES users(steam_id),
    expires_at INTEGER,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX squads_expires_at ON squads(expires_at) WHERE expires_at IS NOT NULL;

  CREATE TABLE squad_members (
    squad_id TEXT NOT NULL REFERENCES squads(id) ON DELETE CASCADE,
    steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
    shares_skins INTEGER NOT NULL DEFAULT 1,
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (squad_id, steam_id)
  ) STRICT;
  CREATE INDEX squad_members_steam_id ON squad_members(steam_id);

  CREATE TABLE squad_invites (
    code_hash TEXT NOT NULL UNIQUE,
    squad_id TEXT NOT NULL REFERENCES squads(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    max_uses INTEGER,
    uses INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX squad_invites_squad_id ON squad_invites(squad_id);

  CREATE TABLE loadouts (
    steam_id TEXT PRIMARY KEY REFERENCES users(steam_id) ON DELETE CASCADE,
    loadout TEXT NOT NULL,
    revision INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT;
  `,
  `
  CREATE TABLE pending_logins (
    state TEXT PRIMARY KEY,
    challenge TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    steam_id TEXT,
    code_hash TEXT UNIQUE,
    CHECK ((steam_id IS NULL) = (code_hash IS NULL))
  ) STRICT;

  CREATE TABLE tokens (
    token_hash TEXT PRIMARY KEY,
    steam_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX tokens_steam_id ON tokens(steam_id);
  `,
  "ALTER TABLE users ADD COLUMN last_seen_at INTEGER;",
  "ALTER TABLE users ADD COLUMN display_name TEXT;",
  "ALTER TABLE users ADD COLUMN in_game_at INTEGER;",
  "ALTER TABLE users ADD COLUMN activity TEXT;",
  "ALTER TABLE users ADD COLUMN mains TEXT;",
  "ALTER TABLE users ADD COLUMN main_priorities TEXT;",
];

export const migrate = (db: Database): void => {
  db.transaction(() => {
    db.run(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL) STRICT",
    );
    const applied =
      db
        .query<{ version: number | null }, []>(
          "SELECT MAX(version) AS version FROM schema_migrations",
        )
        .get()?.version ?? 0;
    for (const [index, sql] of migrations.entries()) {
      const version = index + 1;
      if (version <= applied) continue;
      db.run(sql);
      db.run(
        "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
        [version, Date.now()],
      );
    }
  })();
};

export const openDatabase = (path: string): Database => {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true, strict: true });
  db.run("PRAGMA journal_mode = WAL");
  // foreign_keys is a no-op inside a transaction, so it must be set before migrating
  db.run("PRAGMA foreign_keys = ON");
  db.run("PRAGMA busy_timeout = 5000");
  migrate(db);
  return db;
};
