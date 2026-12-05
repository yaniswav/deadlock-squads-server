import { ConfigurationError } from "./errors";
import { steamId64Schema } from "./protocol";
import { z } from "zod";

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1"]);

const isPublicOrigin = (url: URL): boolean =>
  url.pathname === "/" &&
  url.search === "" &&
  url.hash === "" &&
  url.username === "" &&
  url.password === "" &&
  (url.protocol === "https:" ||
    (url.protocol === "http:" && LOCAL_HOSTNAMES.has(url.hostname)));

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3010),
  /** Normalized to its origin, which is also the Steam OpenID realm. */
  PUBLIC_URL: z
    .string()
    .refine(
      (value) => URL.canParse(value) && isPublicOrigin(new URL(value)),
      "must be an origin without path, query or credentials, using https unless the host is localhost or 127.0.0.1",
    )
    .transform((value) => new URL(value).origin),
  DB_PATH: z.string().min(1).default("./data/sync.db"),
  /** `strict` admits only ALLOWED_STEAM_IDS; `closed` also lets other accounts join squads by invite; `open` fully admits every signed-in Steam account. */
  ACCESS_MODE: z.enum(["strict", "closed", "open"]).default("closed"),
  ALLOWED_STEAM_IDS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((steamId) => steamId.trim())
        .filter((steamId) => steamId.length > 0),
    )
    .pipe(z.array(steamId64Schema)),
  /** `true` only when exactly one reverse proxy appends the client address to X-Forwarded-For. */
  TRUSTED_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** Discord webhook that receives bug reports; unset or empty turns `POST /v1/bug-reports` off. */
  BUG_REPORT_WEBHOOK_URL: z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .refine(
      (value) =>
        value === undefined ||
        (URL.canParse(value) && new URL(value).protocol === "https:"),
      "must be an https URL",
    ),
});

export const parseEnv = (source: Record<string, string | undefined>) => {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigurationError(z.prettifyError(parsed.error));
  }
  return parsed.data;
};
