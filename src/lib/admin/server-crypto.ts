import { createHash, timingSafeEqual } from "node:crypto";

function assertServerOnlyContext(): void {
  if (typeof window !== "undefined") {
    throw new Error("server-crypto.ts só pode ser executado no servidor.");
  }
}

export function hashValueSha256(value: string): string {
  assertServerOnlyContext();
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function constantTimeSecretMatch(provided: string, expected: string): boolean {
  assertServerOnlyContext();
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export function extractClientFingerprint(request: Request): {
  ipHash: string;
  userAgent: string;
} {
  assertServerOnlyContext();
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const candidateIp =
    forwardedFor?.split(",")[0]?.trim() || realIp?.trim() || "local";

  const userAgentRaw = request.headers.get("user-agent")?.trim() || "unknown";
  return {
    ipHash: hashValueSha256(`ip:${candidateIp}`),
    userAgent: userAgentRaw.slice(0, 180),
  };
}
