import { hash, verify } from "@node-rs/argon2";

/** Dummy argon2id hash used when the user is missing (timing-safe login). */
export const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$E+NXZKmUB33e8rRSUGxZiQ$iZLNvfKu8yaW3ZuOXbZJDZ5pfM4B90FpHXxEmTnm38o";

export async function hashPassword(password: string): Promise<string> {
  return hash(password);
}

export async function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    // Invalid / non-argon2 hash (e.g. old seed placeholder) → fail closed.
    return false;
  }
}
