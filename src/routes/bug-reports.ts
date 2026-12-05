import {
  type CreateBugReportInput,
  type CreateBugReportResponse,
  createBugReportInputSchema,
} from "../protocol";
import { type Context, Hono } from "hono";
import { createAttemptLimiter } from "../attempt-limiter";
import {
  BugReportForwardError,
  NotFoundError,
  RateLimitError,
} from "../errors";
import { type AppEnv, parseJsonBody, rateLimitAddress } from "../http";
import { logger } from "../logger";

export type WebhookFetch = (
  url: string,
  init: RequestInit,
) => Promise<Response>;

const HOUR_MS = 60 * 60 * 1000;
const FORWARD_TIMEOUT_MS = 10_000;
const PREVIEW_LENGTH = 300;
const GLOBAL_KEY = ["global"];

/** Discord message: a short summary line, the full text as an attachment, and no pings from user text. */
const discordReportBody = (
  id: string,
  { description, logs, appVersion, os }: CreateBugReportInput,
): FormData => {
  const preview =
    description.length > PREVIEW_LENGTH
      ? `${description.slice(0, PREVIEW_LENGTH)}…`
      : description;
  const form = new FormData();
  form.append(
    "payload_json",
    JSON.stringify({
      content: `Bug report ${id} | app ${appVersion || "?"} | ${os || "?"}\n${preview}`,
      allowed_mentions: { parse: [] },
    }),
  );
  form.append(
    "files[0]",
    new Blob([`${description}\n\n--- logs ---\n${logs}`], {
      type: "text/plain",
    }),
    "report.txt",
  );
  return form;
};

export const createBugReportRoutes = ({
  webhookUrl,
  fetchWebhook,
  clock,
  resolveClientIp,
}: {
  webhookUrl: string | undefined;
  fetchWebhook: WebhookFetch;
  clock: () => number;
  resolveClientIp: (c: Context) => string;
}) => {
  const perAccount = createAttemptLimiter(3, HOUR_MS);
  const perAddress = createAttemptLimiter(5, HOUR_MS);
  const overall = createAttemptLimiter(30, HOUR_MS);

  return new Hono<AppEnv>().post("/", async (c) => {
    if (webhookUrl === undefined) {
      throw new NotFoundError("Bug reports are off on this server");
    }
    const report = await parseJsonBody(c, createBugReportInputSchema);
    const now = clock();
    const account = [`steam:${c.get("steamId")}`];
    const address = [`ip:${rateLimitAddress(resolveClientIp(c))}`];
    if (
      perAccount.isBlocked(account, now) ||
      perAddress.isBlocked(address, now) ||
      overall.isBlocked(GLOBAL_KEY, now)
    ) {
      throw new RateLimitError("Too many bug reports, try again later");
    }
    perAccount.record(account, now);
    perAddress.record(address, now);
    overall.record(GLOBAL_KEY, now);

    const id = crypto.randomUUID();
    const failure = await fetchWebhook(webhookUrl, {
      method: "POST",
      body: discordReportBody(id, report),
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    }).then(
      (response) => (response.ok ? null : { status: response.status }),
      (error) => ({
        reason: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    if (failure !== null) {
      // The webhook URL is a secret and the report body is user data, so neither is logged.
      logger
        .withMetadata({ reportId: id, ...failure })
        .warn("Bug report forward failed");
      throw new BugReportForwardError();
    }
    const response: CreateBugReportResponse = { id };
    return c.json(response, 202);
  });
};
