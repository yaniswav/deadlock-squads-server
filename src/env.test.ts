import { expect, it } from "bun:test";
import { ConfigurationError } from "./errors";
import { parseEnv } from "./env";

const ORIGIN = "https://sync.example.com";

const publicUrl = (value: string) => parseEnv({ PUBLIC_URL: value }).PUBLIC_URL;

it("accepts an https origin, or plain http on localhost, as PUBLIC_URL", () => {
  expect(publicUrl("https://Sync.Example.com:443/")).toBe(ORIGIN);
  expect(publicUrl("http://localhost:3010")).toBe("http://localhost:3010");
  expect(publicUrl("http://127.0.0.1:3010/")).toBe("http://127.0.0.1:3010");
  for (const value of [
    "http://sync.example.com",
    "http://localhost.example.com",
    "ftp://sync.example.com",
    `${ORIGIN}/sync`,
    `${ORIGIN}/?mode=open`,
    `${ORIGIN}/#top`,
    "https://user:pass@sync.example.com",
    "sync.example.com",
  ]) {
    expect(() => publicUrl(value)).toThrow(ConfigurationError);
  }
});

it("turns bug reports on only for an https webhook URL", () => {
  const webhook = (value?: string) =>
    parseEnv({ PUBLIC_URL: ORIGIN, BUG_REPORT_WEBHOOK_URL: value })
      .BUG_REPORT_WEBHOOK_URL;
  expect(webhook()).toBeUndefined();
  expect(webhook("")).toBeUndefined();
  expect(webhook("https://discord.com/api/webhooks/1/x")).toBe(
    "https://discord.com/api/webhooks/1/x",
  );
  for (const value of ["http://discord.com/api/webhooks/1/x", "discord.com"]) {
    expect(() => webhook(value)).toThrow(ConfigurationError);
  }
});
