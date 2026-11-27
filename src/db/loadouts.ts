import type { Database } from "bun:sqlite";
import { RuntimeError } from "@deadlock-mods/common";
import {
  type Loadout,
  loadoutSchema,
  type OwnLoadout,
} from "@deadlock-mods/shared";

export interface LoadoutRow {
  loadout: string;
  revision: number;
  updated_at: number;
}

export const toOwnLoadout = (row: LoadoutRow): OwnLoadout => ({
  revision: row.revision,
  updatedAt: new Date(row.updated_at).toISOString(),
  loadout: loadoutSchema.parse(JSON.parse(row.loadout)),
});

export const findLoadout = (db: Database, steamId: string): LoadoutRow | null =>
  db
    .query<LoadoutRow, [string]>(
      "SELECT loadout, revision, updated_at FROM loadouts WHERE steam_id = ?",
    )
    .get(steamId);

export const publishLoadout = (
  db: Database,
  steamId: string,
  loadout: Loadout,
  now: number,
): LoadoutRow => {
  const row = db
    .query<LoadoutRow, [string, string, number]>(
      `INSERT INTO loadouts (steam_id, loadout, revision, updated_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (steam_id) DO UPDATE SET
         loadout = excluded.loadout,
         revision = loadouts.revision + 1,
         updated_at = excluded.updated_at
       RETURNING loadout, revision, updated_at`,
    )
    .get(steamId, JSON.stringify(loadout), now);
  if (!row) throw new RuntimeError("Loadout upsert returned no row");
  return row;
};
