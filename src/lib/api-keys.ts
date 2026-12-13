import { createHash, randomBytes } from "crypto";

export function generateDeviceApiKey(): { rawKey: string; prefix: string; hash: string } {
  const rawKey = `blk_${randomBytes(24).toString("base64url")}`;
  const prefix = rawKey.slice(0, 12);
  return { rawKey, prefix, hash: hashApiKey(rawKey) };
}

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}
