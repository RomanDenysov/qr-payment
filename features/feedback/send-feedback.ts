"use server";

import { track } from "@vercel/analytics/server";
import { headers } from "next/headers";
import { after } from "next/server";
import { env } from "@/env";
import { createRateLimiter, getClientIp } from "@/lib/api/rate-limiter";
import type { SendFeedbackResult } from "./deliver-feedback";
import { deliverFeedback } from "./deliver-feedback";

const checkFeedbackLimit = createRateLimiter([
  { limit: 5, prefix: "feedback", windowMs: 10 * 60_000 },
]);

/** Public server action: anyone can call it with any argument. */
export async function sendFeedback(
  input: unknown
): Promise<SendFeedbackResult> {
  const result = await deliverFeedback(input, {
    botToken: env.TELEGRAM_BOT_TOKEN,
    chatId: env.TELEGRAM_CHAT_ID,
    checkLimit: checkFeedbackLimit,
    ip: getClientIp({ headers: await headers() }),
  });

  if (result.success || result.error !== "invalid-input") {
    after(() => {
      const tracked = result.success
        ? track("feature_request_submitted")
        : track("feature_request_failed", { reason: result.error });
      return tracked.catch((err) =>
        console.error("[Feedback] Failed to track event:", err)
      );
    });
  }
  return result;
}
