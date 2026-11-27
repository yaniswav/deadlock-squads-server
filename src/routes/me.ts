import type { Database } from "bun:sqlite";
import { updateProfileInputSchema } from "@deadlock-mods/shared";
import { Hono } from "hono";
import { createAttemptLimiter } from "../attempt-limiter";
import { setDisplayName } from "../db/squads";
import { RateLimitError } from "../errors";
import { type AppEnv, parseJsonBody } from "../http";

const MAX_PROFILE_UPDATES = 20;
const PROFILE_UPDATE_WINDOW_MS = 10 * 60 * 1000;

export const createMeRoutes = (db: Database, clock: () => number) => {
  const profileUpdates = createAttemptLimiter(
    MAX_PROFILE_UPDATES,
    PROFILE_UPDATE_WINDOW_MS,
  );

  return new Hono<AppEnv>().put("/", async (c) => {
    const steamId = c.get("steamId");
    const now = clock();
    const keys = [`steam:${steamId}`];
    if (profileUpdates.isBlocked(keys, now)) throw new RateLimitError();
    profileUpdates.record(keys, now);

    const { displayName } = await parseJsonBody(c, updateProfileInputSchema);
    setDisplayName(db, steamId, displayName);
    return c.body(null, 204);
  });
};
