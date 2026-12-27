/// <reference types="bun" />

import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type { Limiter } from "./rate-limiter";
import {
  createMemoryLimiter,
  createRateLimiter,
  getClientIp,
} from "./rate-limiter";

const WINDOWS = [
  { limit: 3, prefix: "t:min", windowMs: 60_000 },
  { limit: 5, prefix: "t:day", windowMs: 86_400_000 },
];

let errorLog: ReturnType<typeof spyOn>;
beforeEach(() => {
  errorLog = spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  errorLog.mockRestore();
});

/** A limiter that counts its calls and answers as told. */
function fakeLimiter(answer: Partial<Awaited<ReturnType<Limiter["limit"]>>>) {
  const fake = {
    calls: 0,
    limit: () => {
      fake.calls += 1;
      return Promise.resolve({
        success: true,
        remaining: 1,
        reset: 1000,
        ...answer,
      });
    },
  };
  return fake;
}

test("a request the minute limit rejects costs no daily token", async () => {
  const minute = fakeLimiter({ success: false, remaining: 0, reset: 42_000 });
  const daily = fakeLimiter({});
  const check = createRateLimiter(WINDOWS, () => [minute, daily]);

  expect(await check("a")).toEqual({
    success: false,
    limit: 3,
    remaining: 0,
    resetAt: new Date(42_000),
  });
  expect(daily.calls).toBe(0);
});

test("a daily rejection reports the daily window", async () => {
  const check = createRateLimiter(WINDOWS, () => [
    fakeLimiter({ remaining: 2 }),
    fakeLimiter({ success: false, remaining: 0, reset: 9000 }),
  ]);
  expect(await check("a")).toEqual({
    success: false,
    limit: 5,
    remaining: 0,
    resetAt: new Date(9000),
  });
});

test("limit, remaining and reset come from the window with less left", async () => {
  const minuteFirst = createRateLimiter(WINDOWS, () => [
    fakeLimiter({ remaining: 1, reset: 1000 }),
    fakeLimiter({ remaining: 4, reset: 9000 }),
  ]);
  expect(await minuteFirst("a")).toMatchObject({
    limit: 3,
    remaining: 1,
    resetAt: new Date(1000),
  });

  const dayFirst = createRateLimiter(WINDOWS, () => [
    fakeLimiter({ remaining: 2, reset: 1000 }),
    fakeLimiter({ remaining: 0, reset: 9000 }),
  ]);
  expect(await dayFirst("a")).toMatchObject({
    success: true,
    limit: 5,
    remaining: 0,
    resetAt: new Date(9000),
  });
});

const FAILING: [string, () => Limiter[] | null][] = [
  ["is not configured", () => null],
  [
    "throws while connecting",
    () => {
      throw new Error("bad url");
    },
  ],
  [
    "rejects",
    () => WINDOWS.map(() => ({ limit: () => Promise.reject(new Error("x")) })),
  ],
  [
    "times out",
    () => WINDOWS.map(() => fakeLimiter({ success: true, reason: "timeout" })),
  ],
];

for (const [name, createPrimary] of FAILING) {
  test(`the limits hold in memory when Redis ${name}`, async () => {
    const check = createRateLimiter(WINDOWS, createPrimary);
    const results: boolean[] = [];
    for (let i = 0; i < 4; i += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: the calls are counted in order
      results.push((await check("a")).success);
    }
    expect(results).toEqual([true, true, true, false]);
    expect((await check("b")).success).toBe(true);
  });
}

test("a memory window opens again after it ends", async () => {
  let time = 0;
  const limiter = createMemoryLimiter(
    { limit: 1, windowMs: 100 },
    { now: () => time }
  );
  expect(await limiter.limit("a")).toEqual({
    success: true,
    remaining: 0,
    reset: 100,
  });
  time = 99;
  expect((await limiter.limit("a")).success).toBe(false);
  time = 100;
  expect(await limiter.limit("a")).toEqual({
    success: true,
    remaining: 0,
    reset: 200,
  });
});

test("the memory limiter forgets the oldest client when it is full", async () => {
  const limiter = createMemoryLimiter(
    { limit: 1, windowMs: 100 },
    { maxClients: 2, now: () => 0 }
  );
  await limiter.limit("a");
  await limiter.limit("b");
  await limiter.limit("c");
  expect((await limiter.limit("c")).success).toBe(false);
  expect((await limiter.limit("b")).success).toBe(false);
  expect((await limiter.limit("a")).success).toBe(true);
});

test("getClientIp prefers the first forwarded address", () => {
  const ip = (headers: Record<string, string>) =>
    getClientIp({ headers: new Headers(headers) });
  expect(
    ip({ "x-forwarded-for": " 1.2.3.4 , 5.6.7.8", "x-real-ip": "9.9.9.9" })
  ).toBe("1.2.3.4");
  expect(ip({ "x-forwarded-for": "", "x-real-ip": "9.9.9.9" })).toBe("9.9.9.9");
  expect(ip({})).toBe("127.0.0.1");
});
