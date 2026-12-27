/// <reference types="bun" />

import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import * as nextServer from "next/server";
import { MINUTE_LIMIT } from "@/lib/api/rate-limiter";

const UNIX_SECONDS_RE = /^\d{10}$/u;
const IBAN = "SK3112000000198742637541";
const realNextServer = { ...nextServer };

let POST: typeof import("./route").POST;
let ip = 0;
const savedEnv = { ...process.env };
const muted = (["log", "warn", "debug"] as const).map((level) =>
  spyOn(console, level).mockImplementation(() => undefined)
);

beforeAll(async () => {
  // Never a real Redis, even when .env.local names one.
  process.env.UPSTASH_REDIS_REST_URL = "";
  process.env.UPSTASH_REDIS_REST_TOKEN = "";
  // after() works only inside a request that Next.js handles.
  mock.module("next/server", () => ({
    ...realNextServer,
    after: () => undefined,
  }));
  ({ POST } = await import("./route"));
});

afterAll(() => {
  mock.module("next/server", () => realNextServer);
  for (const key of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  for (const spy of muted) {
    spy.mockRestore();
  }
});

beforeEach(() => {
  ip += 1;
});

const send = (body: unknown) =>
  POST(
    new nextServer.NextRequest("http://localhost/api/v1/qr", {
      method: "POST",
      headers: { "x-forwarded-for": `10.0.0.${ip}` },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );

const FORMATS = [
  { paymentFormat: "bysquare", iban: IBAN, recipientName: "Ján Novák" },
  { paymentFormat: "spayd", iban: "CZ6508000000192000145399", currency: "CZK" },
  { paymentFormat: "epc", iban: IBAN, recipientName: "Ján Novák" },
];

for (const request of FORMATS) {
  test(`draws a ${request.paymentFormat} code`, async () => {
    const response = await send({ ...request, amount: 12.5 });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      success: true,
      amount: 12.5,
      format: "png",
      iban: request.iban,
    });
    expect(body.data).toStartWith("data:image/png;base64,");
    expect(body.warnings).toBeUndefined();

    const { headers } = response;
    expect(headers.get("X-RateLimit-Limit")).toBe(String(MINUTE_LIMIT));
    expect(headers.get("X-RateLimit-Remaining")).toBe(String(MINUTE_LIMIT - 1));
    const secondsLeft =
      Number(headers.get("X-RateLimit-Reset")) - Date.now() / 1000;
    expect(secondsLeft).toBeGreaterThan(0);
    expect(secondsLeft).toBeLessThanOrEqual(61);
  });
}

test("returns SVG markup and warns about a missing payee name", async () => {
  const body = await (await send({ iban: IBAN, format: "svg" })).json();
  expect(body.data).toContain("<svg");
  expect(body.warnings).toHaveLength(1);
});

test("explains what is wrong with a request", async () => {
  const response = await send({ iban: "SK00", size: 5, paymentFormat: "epc" });
  expect(response.status).toBe(400);
  const { success, error } = await response.json();
  expect(success).toBe(false);
  expect(error).toMatchObject({
    code: "VALIDATION_ERROR",
    message: expect.any(String),
    hint: expect.any(String),
    docs: expect.any(String),
  });
  const paths = error.issues.map(({ path }: { path: string }) => path);
  expect(paths).toContain("iban");
  expect(paths).toContain("size");

  const notJson = await send("{");
  expect(notJson.status).toBe(400);
  expect((await notJson.json()).error.code).toBe("VALIDATION_ERROR");
});

test("answers 429 with the wait after the minute limit", async () => {
  for (let i = 0; i < MINUTE_LIMIT; i += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: the requests are counted in order
    expect((await send("{")).status).toBe(400);
  }
  const response = await send({ iban: IBAN });
  expect(response.status).toBe(429);
  expect((await response.json()).error.code).toBe("RATE_LIMIT");
  expect(response.headers.get("X-RateLimit-Limit")).toBe(String(MINUTE_LIMIT));
  expect(response.headers.get("X-RateLimit-Remaining")).toBe("0");
  expect(response.headers.get("X-RateLimit-Reset")).toMatch(UNIX_SECONDS_RE);
  const retryAfter = Number(response.headers.get("Retry-After"));
  expect(retryAfter).toBeGreaterThan(0);
  expect(retryAfter).toBeLessThanOrEqual(60);
});
