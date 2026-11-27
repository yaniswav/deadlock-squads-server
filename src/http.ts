import { ValidationError } from "@deadlock-mods/common";
import type { Context } from "hono";
import { getConnInfo } from "hono/bun";
import { z } from "zod";

export interface AppEnv {
  Variables: { steamId: string };
}

export const parseJsonBody = async <T extends z.ZodType>(
  c: Context,
  schema: T,
): Promise<z.output<T>> => {
  const result = schema.safeParse(await c.req.json().catch(() => null));
  if (!result.success) throw new ValidationError(z.prettifyError(result.error));
  return result.data;
};

/** Behind the trusted proxy only the rightmost X-Forwarded-For entry is not client-supplied. */
export const createClientIpResolver =
  (trustedProxy: boolean) =>
  (c: Context): string => {
    // shortcut: trusts exactly one proxy hop, so behind chained proxies every client shares the last hop's address and the /auth per-IP limits turn global; count trusted hops from the right once a deployment chains proxies
    const forwarded = trustedProxy
      ? c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim()
      : undefined;
    return forwarded || (getConnInfo(c).remote.address ?? "unknown");
  };
