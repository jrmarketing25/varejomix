import { createSupabaseAdminClient } from "@/lib/supabase/admin";

interface RateLimitOptions {
  bucket: string;
  keyHash: string;
  maxAttempts: number;
  windowSeconds: number;
  failClosed: boolean;
}

export interface RateLimitDecision {
  allowed: boolean;
  unavailable: boolean;
  remaining: number;
  retryAfterSeconds: number;
  mode: "persistent_db" | "memory_fallback" | "fail_closed";
}

interface MemoryBucketEntry {
  attempts: number;
  windowStartedAtMs: number;
  blockedUntilMs: number | null;
}

const memoryBuckets = new Map<string, MemoryBucketEntry>();

function checkMemoryFallback(options: RateLimitOptions): RateLimitDecision {
  const mapKey = `${options.bucket}:${options.keyHash}`;
  const now = Date.now();
  const windowMs = options.windowSeconds * 1000;
  const current = memoryBuckets.get(mapKey);

  if (current?.blockedUntilMs && current.blockedUntilMs > now) {
    return {
      allowed: false,
      unavailable: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((current.blockedUntilMs - now) / 1000)),
      mode: "memory_fallback",
    };
  }

  if (
    !current ||
    current.windowStartedAtMs + windowMs <= now ||
    (current.blockedUntilMs && current.blockedUntilMs <= now)
  ) {
    memoryBuckets.set(mapKey, {
      attempts: 1,
      windowStartedAtMs: now,
      blockedUntilMs: null,
    });
    return {
      allowed: true,
      unavailable: false,
      remaining: Math.max(0, options.maxAttempts - 1),
      retryAfterSeconds: 0,
      mode: "memory_fallback",
    };
  }

  const nextAttempts = current.attempts + 1;
  if (nextAttempts > options.maxAttempts) {
    const blockedUntilMs = current.windowStartedAtMs + windowMs;
    memoryBuckets.set(mapKey, {
      attempts: nextAttempts,
      windowStartedAtMs: current.windowStartedAtMs,
      blockedUntilMs,
    });
    return {
      allowed: false,
      unavailable: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((blockedUntilMs - now) / 1000)),
      mode: "memory_fallback",
    };
  }

  memoryBuckets.set(mapKey, {
    attempts: nextAttempts,
    windowStartedAtMs: current.windowStartedAtMs,
    blockedUntilMs: null,
  });

  return {
    allowed: true,
    unavailable: false,
    remaining: Math.max(0, options.maxAttempts - nextAttempts),
    retryAfterSeconds: 0,
    mode: "memory_fallback",
  };
}

/**
 * Aplica rate limiting persistente em PostgreSQL via `public.admin_check_rate_limit`.
 * Quando `failClosed = true` (obrigatório para bootstrap), falha fechada se a RPC persistente
 * não estiver disponível.
 */
export async function checkPersistentRateLimit(
  options: RateLimitOptions,
): Promise<RateLimitDecision> {
  if (typeof window !== "undefined") {
    throw new Error("rate-limit.ts só pode ser executado no servidor.");
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    if (options.failClosed) {
      return {
        allowed: false,
        unavailable: true,
        remaining: 0,
        retryAfterSeconds: 60,
        mode: "fail_closed",
      };
    }
    return checkMemoryFallback(options);
  }

  const { data, error } = await adminClient.rpc("admin_check_rate_limit", {
    p_bucket: options.bucket,
    p_key_hash: options.keyHash,
    p_max_attempts: options.maxAttempts,
    p_window_seconds: options.windowSeconds,
  });

  const row = Array.isArray(data)
    ? (data[0] as
        | {
            allowed?: boolean;
            remaining?: number;
            retry_after_seconds?: number;
          }
        | undefined)
    : undefined;

  if (error || !row || typeof row.allowed !== "boolean") {
    if (options.failClosed) {
      return {
        allowed: false,
        unavailable: true,
        remaining: 0,
        retryAfterSeconds: 60,
        mode: "fail_closed",
      };
    }
    return checkMemoryFallback(options);
  }

  return {
    allowed: row.allowed,
    unavailable: false,
    remaining: typeof row.remaining === "number" ? row.remaining : 0,
    retryAfterSeconds:
      typeof row.retry_after_seconds === "number" ? row.retry_after_seconds : 0,
    mode: "persistent_db",
  };
}
