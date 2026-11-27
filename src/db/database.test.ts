import { Database } from "bun:sqlite";
import { afterEach, expect, it } from "bun:test";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate, openDatabase } from "./database";

const dir = join(tmpdir(), `sync-server-${crypto.randomUUID()}`);

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

it("applies migrations once, across reopen and repeated runs", () => {
  const path = join(dir, "nested", "sync.db");
  openDatabase(path).close();

  const db = openDatabase(path);
  migrate(db);
  const versions = db
    .query<{ version: number }, []>("SELECT version FROM schema_migrations")
    .all();
  const foreignKeys = db
    .query<{ foreign_keys: number }, []>("PRAGMA foreign_keys")
    .get();
  db.close();

  expect(versions).toEqual([
    { version: 1 },
    { version: 2 },
    { version: 3 },
    { version: 4 },
    { version: 5 },
    { version: 6 },
    { version: 7 },
    { version: 8 },
    { version: 9 },
  ]);
  expect(foreignKeys?.foreign_keys).toBe(1);
});

it("purges expired invites through an index", () => {
  const db = openDatabase(":memory:");
  const plan = db
    .query<{ detail: string }, [number]>(
      "EXPLAIN QUERY PLAN DELETE FROM squad_invites WHERE expires_at <= ?",
    )
    .all(0);
  db.close();

  expect(plan.map((step) => step.detail).join("\n")).toContain(
    "INDEX squad_invites_expires_at",
  );
});

it("adds last_seen_at to users of a database created before it", () => {
  const path = join(dir, "legacy.db");
  mkdirSync(dir, { recursive: true });
  const legacy = new Database(path, { create: true, strict: true });
  migrate(legacy);
  legacy.run("DELETE FROM schema_migrations WHERE version >= 3");
  legacy.run("ALTER TABLE users DROP COLUMN main_priorities");
  legacy.run("ALTER TABLE users DROP COLUMN mains");
  legacy.run("ALTER TABLE users DROP COLUMN activity");
  legacy.run("ALTER TABLE users DROP COLUMN in_game_at");
  legacy.run("ALTER TABLE users DROP COLUMN display_name");
  legacy.run("ALTER TABLE users DROP COLUMN last_seen_at");
  legacy.run("INSERT INTO users (steam_id, created_at) VALUES ('1', 1)");
  legacy.close();

  const db = openDatabase(path);
  const user = db
    .query<{ last_seen_at: number | null }, []>(
      "SELECT last_seen_at FROM users WHERE steam_id = '1'",
    )
    .get();
  db.close();

  expect(user).toEqual({ last_seen_at: null });
});

it("adds display_name to users of a database created before it", () => {
  const path = join(dir, "legacy.db");
  mkdirSync(dir, { recursive: true });
  const legacy = new Database(path, { create: true, strict: true });
  migrate(legacy);
  legacy.run("DELETE FROM schema_migrations WHERE version >= 4");
  legacy.run("ALTER TABLE users DROP COLUMN main_priorities");
  legacy.run("ALTER TABLE users DROP COLUMN mains");
  legacy.run("ALTER TABLE users DROP COLUMN activity");
  legacy.run("ALTER TABLE users DROP COLUMN in_game_at");
  legacy.run("ALTER TABLE users DROP COLUMN display_name");
  legacy.run("INSERT INTO users (steam_id, created_at) VALUES ('1', 1)");
  legacy.close();

  const db = openDatabase(path);
  const user = db
    .query<{ display_name: string | null }, []>(
      "SELECT display_name FROM users WHERE steam_id = '1'",
    )
    .get();
  db.close();

  expect(user).toEqual({ display_name: null });
});

it("adds in_game_at to users of a database created before it", () => {
  const path = join(dir, "legacy.db");
  mkdirSync(dir, { recursive: true });
  const legacy = new Database(path, { create: true, strict: true });
  migrate(legacy);
  legacy.run("DELETE FROM schema_migrations WHERE version >= 5");
  legacy.run("ALTER TABLE users DROP COLUMN main_priorities");
  legacy.run("ALTER TABLE users DROP COLUMN mains");
  legacy.run("ALTER TABLE users DROP COLUMN activity");
  legacy.run("ALTER TABLE users DROP COLUMN in_game_at");
  legacy.run("INSERT INTO users (steam_id, created_at) VALUES ('1', 1)");
  legacy.close();

  const db = openDatabase(path);
  const user = db
    .query<{ in_game_at: number | null }, []>(
      "SELECT in_game_at FROM users WHERE steam_id = '1'",
    )
    .get();
  db.close();

  expect(user).toEqual({ in_game_at: null });
});

it("adds activity to users of a database created before it", () => {
  const path = join(dir, "legacy.db");
  mkdirSync(dir, { recursive: true });
  const legacy = new Database(path, { create: true, strict: true });
  migrate(legacy);
  legacy.run("DELETE FROM schema_migrations WHERE version >= 6");
  legacy.run("ALTER TABLE users DROP COLUMN main_priorities");
  legacy.run("ALTER TABLE users DROP COLUMN mains");
  legacy.run("ALTER TABLE users DROP COLUMN activity");
  legacy.run("INSERT INTO users (steam_id, created_at) VALUES ('1', 1)");
  legacy.close();

  const db = openDatabase(path);
  const user = db
    .query<{ activity: string | null }, []>(
      "SELECT activity FROM users WHERE steam_id = '1'",
    )
    .get();
  db.close();

  expect(user).toEqual({ activity: null });
});

it("adds mains to users of a database created before it", () => {
  const path = join(dir, "legacy.db");
  mkdirSync(dir, { recursive: true });
  const legacy = new Database(path, { create: true, strict: true });
  migrate(legacy);
  legacy.run("DELETE FROM schema_migrations WHERE version >= 7");
  legacy.run("ALTER TABLE users DROP COLUMN main_priorities");
  legacy.run("ALTER TABLE users DROP COLUMN mains");
  legacy.run("INSERT INTO users (steam_id, created_at) VALUES ('1', 1)");
  legacy.close();

  const db = openDatabase(path);
  const user = db
    .query<{ mains: string | null }, []>(
      "SELECT mains FROM users WHERE steam_id = '1'",
    )
    .get();
  db.close();

  expect(user).toEqual({ mains: null });
});

it("adds main_priorities to users of a database created before it", () => {
  const path = join(dir, "legacy.db");
  mkdirSync(dir, { recursive: true });
  const legacy = new Database(path, { create: true, strict: true });
  migrate(legacy);
  legacy.run("DELETE FROM schema_migrations WHERE version >= 8");
  legacy.run("ALTER TABLE users DROP COLUMN main_priorities");
  legacy.run("INSERT INTO users (steam_id, created_at) VALUES ('1', 1)");
  legacy.close();

  const db = openDatabase(path);
  const user = db
    .query<{ main_priorities: string | null }, []>(
      "SELECT main_priorities FROM users WHERE steam_id = '1'",
    )
    .get();
  db.close();

  expect(user).toEqual({ main_priorities: null });
});
