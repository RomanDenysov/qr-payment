/// <reference types="bun" />

import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { createRateLimiter } from "@/lib/api/rate-limiter";
import { deliverFeedback } from "./deliver-feedback";

const INPUT = {
  message: "Please add dark mode",
  language: "sk",
  deviceType: "Desktop",
};

const options = (limit = 5) => ({
  botToken: "token",
  chatId: "42",
  checkLimit: createRateLimiter(
    [{ limit, prefix: "t", windowMs: 60_000 }],
    () => null
  ),
  ip: "1.2.3.4",
});

let errorLog: ReturnType<typeof spyOn>;
let telegram: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
beforeEach(() => {
  errorLog = spyOn(console, "error").mockImplementation(() => undefined);
  telegram = spyOn(globalThis, "fetch").mockImplementation((() =>
    Promise.resolve(Response.json({ ok: true }))) as unknown as typeof fetch);
});
afterEach(() => {
  errorLog.mockRestore();
  telegram.mockRestore();
});

test("sends the message to the chat", async () => {
  expect(await deliverFeedback(INPUT, options())).toEqual({ success: true });
  const [url, init] = telegram.mock.calls[0];
  expect(url).toBe("https://api.telegram.org/bottoken/sendMessage");
  const body = JSON.parse(String(init?.body));
  expect(body.chat_id).toBe("42");
  expect(body.text).toContain(INPUT.message);
});

test("refuses bad input without calling Telegram", async () => {
  expect(await deliverFeedback({ message: "" }, options())).toEqual({
    success: false,
    error: "invalid-input",
  });
  expect(telegram).not.toHaveBeenCalled();
});

test("stops one sender at the limit, not the others", async () => {
  const shared = options(1);
  expect(await deliverFeedback(INPUT, shared)).toEqual({ success: true });
  expect(await deliverFeedback(INPUT, shared)).toEqual({
    success: false,
    error: "rate-limited",
  });
  expect(telegram).toHaveBeenCalledTimes(1);
  expect(await deliverFeedback(INPUT, { ...shared, ip: "5.6.7.8" })).toEqual({
    success: true,
  });
});

test("reports a timeout, a refusal and a network failure apart", async () => {
  // The error a real AbortSignal.timeout rejects with, not a made-up one.
  const signal = AbortSignal.timeout(1);
  await new Promise((resolve) => signal.addEventListener("abort", resolve));
  telegram.mockRejectedValueOnce(signal.reason);
  expect(await deliverFeedback(INPUT, options())).toEqual({
    success: false,
    error: "timeout",
  });

  telegram.mockResolvedValueOnce(
    Response.json({ description: "Bad Request" }, { status: 400 })
  );
  expect(await deliverFeedback(INPUT, options())).toEqual({
    success: false,
    error: "api-error",
  });

  telegram.mockRejectedValueOnce(new TypeError("fetch failed"));
  expect(await deliverFeedback(INPUT, options())).toEqual({
    success: false,
    error: "network-error",
  });
});
