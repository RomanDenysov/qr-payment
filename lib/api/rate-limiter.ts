import { Ratelimit } from "@upstash/ratelimit";
import { getRedis } from "@/lib/api/stats";

interface WindowResult {
  remaining: number;
  /** Unix time in ms when the window ends. */
  reset: number;
  success: boolean;
}

export interface Limiter {
  limit: (id: string) => Promise<WindowResult & { reason?: string }>;
}

export interface RateLimitWindow {
  limit: number;
  /** Redis key prefix, unique per window. */
  prefix: string;
  windowMs: number;
}

/** `limit`, `remaining` and `resetAt` all describe the same window. */
export interface RateLimitResult {
  limit: number;
  remaining: number;
  resetAt: Date;
  success: boolean;
}

export type RateLimiter = (id: string) => Promise<RateLimitResult>;

export const MINUTE_LIMIT = 20;
export const DAILY_LIMIT = 100;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Clients the in-memory limiter remembers per window. */
const MEMORY_MAX_CLIENTS = 10_000;
/** How long a request waits for Redis before the in-memory limiter decides. */
const REDIS_TIMEOUT_MS = 2000;

let missingConfigLogged = false;

/** Upstash limiters for the windows, or null when Redis is not configured. */
function redisLimiters(windows: readonly RateLimitWindow[]): Limiter[] | null {
  const redis = getRedis();
  if (!redis) {
    if (!missingConfigLogged) {
      missingConfigLogged = true;
      const log =
        process.env.NODE_ENV === "production" ? console.error : console.warn;
      log(
        "[rate-limiter] UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN not set, limits are counted per server instance"
      );
    }
    return null;
  }
  return windows.map(
    ({ limit, prefix, windowMs }) =>
      new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limit, `${windowMs} ms`),
        prefix,
        timeout: REDIS_TIMEOUT_MS,
      })
  );
}

/**
 * Fixed-window counter in this server instance's memory. Entries sit in the
 * order their windows end, so the expired ones, and the oldest when the map
 * is full, are always at the front.
 */
export function createMemoryLimiter(
  { limit, windowMs }: Pick<RateLimitWindow, "limit" | "windowMs">,
  { maxClients = MEMORY_MAX_CLIENTS, now = Date.now } = {}
): Limiter {
  const clients = new Map<string, { count: number; reset: number }>();

  return {
    limit: (id) => {
      const time = now();
      for (const [key, { reset }] of clients) {
        if (reset > time) {
          break;
        }
        clients.delete(key);
      }

      let client = clients.get(id);
      if (!client) {
        if (clients.size >= maxClients) {
          const [oldest] = clients.keys();
          clients.delete(oldest);
        }
        client = { count: 0, reset: time + windowMs };
        clients.set(id, client);
      }

      const success = client.count < limit;
      if (success) {
        client.count += 1;
      }
      return Promise.resolve({
        success,
        remaining: limit - client.count,
        reset: client.reset,
      });
    },
  };
}

/**
 * Takes a token from each window in order and stops at the first that
 * rejects, so list the shortest first: a request it rejects then costs
 * nothing in the longer ones.
 */
async function checkWindows(
  id: string,
  windows: readonly RateLimitWindow[],
  limiters: readonly Limiter[]
): Promise<RateLimitResult> {
  let tightest: RateLimitResult | undefined;
  for (const [index, { limit }] of windows.entries()) {
    // biome-ignore lint/performance/noAwaitInLoops: a window is charged only after the previous one accepted
    const result = await limiters[index].limit(id);
    if (result.reason === "timeout") {
      // Upstash lets a request through when Redis does not answer in time.
      throw new Error("Redis did not answer in time");
    }
    const current: RateLimitResult = {
      success: result.success,
      limit,
      remaining: result.success ? Math.max(0, result.remaining) : 0,
      resetAt: new Date(result.reset),
    };
    if (!current.success) {
      return current;
    }
    if (!tightest || current.remaining <= tightest.remaining) {
      tightest = current;
    }
  }
  if (!tightest) {
    throw new Error("A rate limiter needs at least one window");
  }
  return tightest;
}

/**
 * Limits by Redis, shared by every server instance. Without Redis, or while
 * it fails, the same limits are counted in this instance's memory, so an
 * outage neither takes the API down nor opens it to everyone.
 */
export function createRateLimiter(
  windows: readonly RateLimitWindow[],
  createPrimary: (
    windows: readonly RateLimitWindow[]
  ) => Limiter[] | null = redisLimiters
): RateLimiter {
  const fallback = windows.map((window) => createMemoryLimiter(window));
  let primary: Limiter[] | null | undefined;

  return async (id) => {
    try {
      if (primary === undefined) {
        primary = createPrimary(windows);
      }
      if (primary) {
        return await checkWindows(id, windows, primary);
      }
    } catch (error) {
      console.error(
        "[rate-limiter] Redis check failed, counting in memory:",
        error
      );
    }
    return checkWindows(id, windows, fallback);
  };
}

/** The public API's limit per IP. */
export const checkRateLimit = createRateLimiter([
  { limit: MINUTE_LIMIT, prefix: "api:qr:min", windowMs: MINUTE_MS },
  { limit: DAILY_LIMIT, prefix: "api:qr:day", windowMs: DAY_MS },
]);

/** The caller's IP. Vercel overwrites x-forwarded-for, so it can't be forged there. */
export function getClientIp({
  headers,
}: {
  headers: Pick<Headers, "get">;
}): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    headers.get("x-real-ip") ||
    "127.0.0.1"
  );
}
