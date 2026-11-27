import type { Database } from "bun:sqlite";
import { ForbiddenError, NotFoundError } from "@deadlock-mods/common";
import {
  createInviteInputSchema,
  createSquadInputSchema,
  joinSquadInputSchema,
  type SquadInvite,
  updateSquadMembershipInputSchema,
} from "@deadlock-mods/shared";
import { Hono } from "hono";
import { createAttemptLimiter } from "../attempt-limiter";
import {
  createSquad,
  deleteSquad,
  getSquad,
  insertInvite,
  joinSquad,
  kickMember,
  leaveSquad,
  listSquads,
  requireOwnership,
  setSharesSkins,
} from "../db/squads";
import { RateLimitError } from "../errors";
import { type AppEnv, parseJsonBody } from "../http";
import { generateInviteCode, hashSecret } from "../secrets";

const HOUR_MS = 60 * 60 * 1000;
const FIRST_INVITE_EXPIRY_HOURS = 24;
const MAX_FAILED_JOINS = 10;
const FAILED_JOIN_WINDOW_MS = 15 * 60 * 1000;

const newInvite = (
  publicUrl: string,
  expiresInHours: number,
  maxUses: number | null,
  now: number,
) => {
  const code = generateInviteCode();
  const expiresAt = now + expiresInHours * HOUR_MS;
  const response: SquadInvite = {
    code,
    expiresAt: new Date(expiresAt).toISOString(),
    maxUses,
    link: `${publicUrl}/join/${code}`,
  };
  return {
    response,
    row: { codeHash: hashSecret(code), expiresAt, maxUses },
  };
};

export const createSquadRoutes = (
  db: Database,
  clock: () => number,
  canCreateSquads: (steamId: string) => boolean,
  publicUrl: string,
) => {
  const failedJoins = createAttemptLimiter(
    MAX_FAILED_JOINS,
    FAILED_JOIN_WINDOW_MS,
  );

  return new Hono<AppEnv>()
    .get("/", (c) => c.json(listSquads(db, c.get("steamId"), clock())))
    .post("/", async (c) => {
      const steamId = c.get("steamId");
      if (!canCreateSquads(steamId)) {
        throw new ForbiddenError(
          "Only accounts listed by this server can create squads",
        );
      }
      const { name, durationHours } = await parseJsonBody(
        c,
        createSquadInputSchema,
      );
      const now = clock();
      const invite = newInvite(publicUrl, FIRST_INVITE_EXPIRY_HOURS, null, now);
      const squadId = createSquad(
        db,
        {
          steamId,
          name,
          expiresAt:
            durationHours === null ? null : now + durationHours * HOUR_MS,
        },
        invite.row,
        now,
      );
      return c.json(
        { squad: getSquad(db, steamId, squadId, now), invite: invite.response },
        201,
      );
    })
    .post("/join", async (c) => {
      const steamId = c.get("steamId");
      const now = clock();
      const keys = [`steam:${steamId}`];
      if (failedJoins.isBlocked(keys, now)) throw new RateLimitError();

      const { code } = await parseJsonBody(c, joinSquadInputSchema);
      const squadId = joinSquad(db, steamId, hashSecret(code), now);
      if (squadId === null) {
        failedJoins.record(keys, now);
        throw new NotFoundError("Invite code is invalid or expired");
      }
      return c.json(getSquad(db, steamId, squadId, now));
    })
    .post("/:id/invites", async (c) => {
      const { expiresInHours, maxUses } = await parseJsonBody(
        c,
        createInviteInputSchema,
      );
      const squadId = c.req.param("id");
      const now = clock();
      const invite = newInvite(publicUrl, expiresInHours, maxUses, now);
      db.transaction(() => {
        requireOwnership(db, squadId, c.get("steamId"));
        insertInvite(db, squadId, invite.row, now);
      })();
      return c.json(invite.response, 201);
    })
    .post("/:id/leave", (c) => {
      leaveSquad(db, c.req.param("id"), c.get("steamId"), canCreateSquads);
      return c.body(null, 204);
    })
    .delete("/:id", (c) => {
      deleteSquad(db, c.req.param("id"), c.get("steamId"));
      return c.body(null, 204);
    })
    .delete("/:id/members/:steamId", (c) => {
      kickMember(
        db,
        c.req.param("id"),
        c.get("steamId"),
        c.req.param("steamId"),
      );
      return c.body(null, 204);
    })
    .patch("/:id/me", async (c) => {
      const { sharesSkins } = await parseJsonBody(
        c,
        updateSquadMembershipInputSchema,
      );
      setSharesSkins(db, c.req.param("id"), c.get("steamId"), sharesSkins);
      return c.body(null, 204);
    });
};
