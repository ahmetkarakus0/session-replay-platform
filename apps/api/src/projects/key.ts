import { randomBytes } from "node:crypto";

/** `pk_` + 24 random bytes as hex (48 hex chars). Never starts with `pk_dev_`. */
export function generatePublicKey(): string {
  for (let i = 0; i < 8; i++) {
    const key = `pk_${randomBytes(24).toString("hex")}`;
    if (!key.startsWith("pk_dev_")) {
      return key;
    }
  }
  // Extremely unlikely; still avoid pk_dev_ by forcing a non-dev prefix byte.
  return `pk_a${randomBytes(23).toString("hex")}`;
}
