import type { Database } from "bun:sqlite";
import {
  updateProfileInputSchema,
  updateStatusInputSchema,
} from "@deadlock-mods/shared";
import { Hono } from "hono";
import { createAttemptLimiter } from "../attempt-limiter";
import { setDisplayName, setInGame } from "../db/squads";
import { RateLimitError } from "../errors";
import { type AppEnv, parseJsonBody } from "../http";

const MAX_PROFILE_UPDATES = 20;
const PROFILE_UPDATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_STATUS_UPDATES = 12;
const STATUS_UPDATE_WINDOW_MS = 60 * 1000;

export const createMeRoutes = (db: Database, clock: () => number) => {
  const profileUpdates = createAttemptLimiter(
    MAX_PROFILE_UPDATES,
    PROFILE_UPDATE_WINDOW_MS,
  );

  const statusUpdates = createAttemptLimiter(
    MAX_STATUS_UPDATES,
    STATUS_UPDATE_WINDOW_MS,
  );

  return new Hono<AppEnv>()
    .put("/", async (c) => {
      const steamId = c.get("steamId");
      const now = clock();
      const keys = [`steam:${steamId}`];
      if (profileUpdates.isBlocked(keys, now)) throw new RateLimitError();
      profileUpdates.record(keys, now);

      const { displayName } = await parseJsonBody(c, updateProfileInputSchema);
      setDisplayName(db, steamId, displayName);
      return c.body(null, 204);
    })
    .put("/status", async (c) => {
      const steamId = c.get("steamId");
      const now = clock();
      const keys = [`steam:${steamId}`];
      if (statusUpdates.isBlocked(keys, now)) throw new RateLimitError();
      statusUpdates.record(keys, now);

      const { inGame } = await parseJsonBody(c, updateStatusInputSchema);
      setInGame(db, steamId, inGame, now);
      return c.body(null, 204);
    });
};
