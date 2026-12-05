import { describe, expect, it } from "bun:test";
import {
  type CreateBugReportInput,
  createBugReportResponseSchema,
  syncServerInfoSchema,
} from "./protocol";
import { createApp } from "./app";
import { openDatabase } from "./db/database";
import type { WebhookFetch } from "./routes/bug-reports";

const ALICE = "76561190000000001";
const BOB = "76561190000000002";
const WEBHOOK = "https://discord.example/api/webhooks/1/secret";
const REPORT: CreateBugReportInput = {
  description: "Squad list stays empty",
  logs: "[sync] request failed",
  appVersion: "1.2.3",
  os: "windows",
};

type Sent = { url: string; body: FormData };
type SetupOptions = {
  webhook?: string | null;
  respond?: () => Promise<Response>;
};
type Caller = { caller?: string | null; ip?: string };

const setup = ({
  webhook = WEBHOOK,
  respond = async () => new Response(null, { status: 204 }),
}: SetupOptions = {}) => {
  const sent: Sent[] = [];
  const fetchWebhook: WebhookFetch = async (url, init) => {
    if (!(init.body instanceof FormData)) throw new Error("not multipart");
    sent.push({ url, body: init.body });
    return respond();
  };
  const app = createApp({
    db: openDatabase(":memory:"),
    publicUrl: "https://sync.example.com",
    accessMode: "open",
    allowedSteamIds: new Set(),
    resolveSteamId: async (c) => c.req.header("x-steam-id") ?? null,
    resolveClientIp: (c) => c.req.header("x-client-ip") ?? "127.0.0.1",
    verifySteamAssertion: async () => false,
    clock: () => Date.parse("2026-01-01T00:00:00Z"),
    bugReportWebhookUrl: webhook ?? undefined,
    fetchWebhook,
  });
  const report = (
    body: Record<string, string> = REPORT,
    { caller = ALICE, ip = "10.0.0.1" }: Caller = {},
  ) => {
    const headers = new Headers({
      "content-type": "application/json",
      "x-client-ip": ip,
    });
    if (caller !== null) headers.set("x-steam-id", caller);
    return app.request("/v1/bug-reports", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  };
  return { app, sent, report };
};

describe("POST /v1/bug-reports", () => {
  it("reports on /info that bug reports are on", async () => {
    const res = await setup().app.request("/info");
    expect(syncServerInfoSchema.parse(await res.json()).bugReports).toBe(true);
  });

  it("is not found while the server has no webhook", async () => {
    const { report, sent } = setup({ webhook: null });
    expect((await report()).status).toBe(404);
    expect(sent).toEqual([]);
  });

  it("requires a signed-in caller", async () => {
    const { report, sent } = setup();
    expect((await report(REPORT, { caller: null })).status).toBe(401);
    expect(sent).toEqual([]);
  });

  it("refuses an invalid report", async () => {
    const { report, sent } = setup();
    expect((await report({ ...REPORT, description: "  " })).status).toBe(400);
    expect(sent).toEqual([]);
  });

  it("forwards a report to the webhook without pings or the caller's identity", async () => {
    const { report, sent } = setup();
    const res = await report();
    expect(res.status).toBe(202);
    const { id } = createBugReportResponseSchema.parse(await res.json());

    expect(sent).toHaveLength(1);
    const [{ url, body }] = sent;
    expect(url).toBe(WEBHOOK);
    const payload = JSON.parse(String(body.get("payload_json")));
    expect(payload.allowed_mentions).toEqual({ parse: [] });
    expect(payload.content).toContain(id);
    expect(payload.content).toContain("1.2.3");
    expect(payload.content).toContain(REPORT.description);
    const file = body.get("files[0]");
    if (!(file instanceof File)) throw new Error("no attachment");
    expect(file.name).toBe("report.txt");
    const text = await file.text();
    expect(text).toContain(REPORT.description);
    expect(text).toContain(REPORT.logs);
    expect(`${payload.content}${text}`).not.toContain(ALICE);
  });

  it("accepts a report at its size caps", async () => {
    const { report } = setup();
    const res = await report({
      ...REPORT,
      description: "é".repeat(2000),
      logs: "\u0001".repeat(20_000),
    });
    expect(res.status).toBe(202);
  });

  it("limits reports per account and per address", async () => {
    const { report, sent } = setup();
    for (let i = 0; i < 3; i++) expect((await report()).status).toBe(202);
    expect((await report()).status).toBe(429);

    // A second account on the same address reaches the per-address cap of 5.
    for (let i = 0; i < 2; i++) {
      expect((await report(REPORT, { caller: BOB })).status).toBe(202);
    }
    expect((await report(REPORT, { caller: BOB })).status).toBe(429);
    expect(sent).toHaveLength(5);
  });

  it("answers 502 when the webhook fails", async () => {
    for (const respond of [
      async () => new Response("nope", { status: 500 }),
      async (): Promise<Response> => {
        throw new DOMException("timed out", "TimeoutError");
      },
    ]) {
      const res = await setup({ respond }).report();
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({
        error: "The bug report could not be delivered, try again later",
        code: "PROVIDER_ERROR",
      });
    }
  });
});
