import z from "zod";
import type { RateLimiter } from "@/lib/api/rate-limiter";

const TIMEOUT_MS = 5000;

const feedbackSchema = z.object({
  message: z.string().min(1).max(500),
  language: z.string().min(1).max(10),
  deviceType: z.string().min(1).max(50),
  email: z.email().max(254).optional(),
});

/** The dialog shows one "could not send" message for all of them. */
export type FeedbackError =
  "invalid-input" | "rate-limited" | "api-error" | "network-error" | "timeout";

export type SendFeedbackResult =
  { success: true } | { success: false; error: FeedbackError };

interface DeliverOptions {
  botToken: string;
  chatId: string;
  checkLimit: RateLimiter;
  ip: string;
}

function formatMessage({
  message,
  language,
  deviceType,
  email,
}: z.infer<typeof feedbackSchema>): string {
  const timestamp = new Date().toLocaleString("sk-SK", {
    timeZone: "Europe/Bratislava",
  });

  return [
    "💡 Feature Request",
    "",
    message,
    "",
    "———",
    `🕐 ${timestamp}`,
    `🌐 ${language}`,
    `📱 ${deviceType}`,
    ...(email ? [`✉️ ${email}`] : []),
  ].join("\n");
}

/** Checks the input and the sender's limit, then sends the message to Telegram. */
export async function deliverFeedback(
  input: unknown,
  { botToken, chatId, checkLimit, ip }: DeliverOptions
): Promise<SendFeedbackResult> {
  const parsed = feedbackSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "invalid-input" };
  }

  const { success: allowed } = await checkLimit(ip);
  if (!allowed) {
    return { success: false, error: "rate-limited" };
  }

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: formatMessage(parsed.data),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      console.error("[Feedback] Telegram API error:", {
        status: response.status,
        description: body?.description,
      });
      return { success: false, error: "api-error" };
    }
    return { success: true };
  } catch (error) {
    // AbortSignal.timeout rejects with TimeoutError, not AbortError.
    if (error instanceof Error && error.name === "TimeoutError") {
      console.error("[Feedback] Request timeout");
      return { success: false, error: "timeout" };
    }
    console.error(
      "[Feedback] Network error:",
      error instanceof Error ? error.message : error
    );
    return { success: false, error: "network-error" };
  }
}
