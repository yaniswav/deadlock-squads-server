import { z } from "zod";

export const submissionTypeSchema = z.enum(["mod", "sound"]);

export const MAX_LOADOUT_HEROES = 64;
export const MAX_LOADOUT_MODS_PER_HERO = 50;
export const MAX_LOADOUT_BYTES = 12 * 1024;

/** SteamID64 in the same 17-digit form the Steam sign-in stores in `account.account_id`. */
export const steamId64Schema = z.string().regex(/^\d{17}$/);

/** File names only: the receiver resolves downloads from the catalog and never follows a URL from a server. */
export const loadoutModSchema = z.object({
  remoteId: z.string().min(1).max(32),
  submissionType: submissionTypeSchema,
  selectedFiles: z.array(z.string().min(1).max(255)).max(20).optional(),
  /** VPKs ticked inside a multi-VPK archive of `selectedFiles`; `path` is relative to the archive. Absent from older clients. */
  selectedVpks: z
    .array(
      z.object({
        archive: z.string().min(1).max(255),
        path: z.string().min(1).max(255),
      }),
    )
    .max(20)
    .optional(),
});

export const loadoutHeroSchema = z.object({
  heroKey: z.string().trim().min(1).max(64),
  mods: z.array(loadoutModSchema).max(MAX_LOADOUT_MODS_PER_HERO),
});

/** Catalog mod ids per hero; never carries file contents. */
export const loadoutSchema = z
  .object({
    version: z.literal("1"),
    heroes: z.array(loadoutHeroSchema).max(MAX_LOADOUT_HEROES),
  })
  .refine(
    (loadout) =>
      new Set(loadout.heroes.map((hero) => hero.heroKey)).size ===
      loadout.heroes.length,
    { message: "Each hero may appear only once", path: ["heroes"] },
  )
  .refine(
    (loadout) =>
      new TextEncoder().encode(JSON.stringify(loadout)).length <=
      MAX_LOADOUT_BYTES,
    { message: `Loadout exceeds ${MAX_LOADOUT_BYTES} bytes` },
  );

/** Publishing replaces the whole loadout; an empty `heroes` list clears it. */
export const publishLoadoutInputSchema = z.object({
  loadout: loadoutSchema,
});

/** `revision` only grows: the server bumps it on every publish. */
export const ownLoadoutSchema = z.object({
  revision: z.number().int(),
  updatedAt: z.string(),
  loadout: loadoutSchema,
});

export type LoadoutMod = z.infer<typeof loadoutModSchema>;
export type LoadoutHero = z.infer<typeof loadoutHeroSchema>;
export type Loadout = z.infer<typeof loadoutSchema>;
export type PublishLoadoutInput = z.infer<typeof publishLoadoutInputSchema>;
export type OwnLoadout = z.infer<typeof ownLoadoutSchema>;
