import type { Database } from "bun:sqlite";
import { NotFoundError } from "@deadlock-mods/common";
import { publishLoadoutInputSchema } from "@deadlock-mods/shared";
import { Hono } from "hono";
import {
  findLoadout,
  ownLoadout,
  publishLoadout,
  toOwnLoadout,
} from "../db/loadouts";
import { type AppEnv, parseJsonBody } from "../http";

export const createLoadoutRoutes = (db: Database, clock: () => number) =>
  new Hono<AppEnv>()
    .get("/", (c) => {
      const row = findLoadout(db, c.get("steamId"));
      const loadout = row && toOwnLoadout(row);
      if (!loadout) throw new NotFoundError("No loadout published yet");
      return c.json(loadout);
    })
    .put("/", async (c) => {
      const { loadout } = await parseJsonBody(c, publishLoadoutInputSchema);
      const row = publishLoadout(db, c.get("steamId"), loadout, clock());
      return c.json(ownLoadout(row, loadout));
    });
