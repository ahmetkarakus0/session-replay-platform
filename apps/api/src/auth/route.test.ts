import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createHash } from "node:crypto";
import {
  emptyResult,
  injectAuthed,
  makePool,
  rowsResult,
  USER_EMAIL,
  USER_ID,
} from "../test/helpers.js";
import { hashPassword } from "./password.js";
import { SESSION_COOKIE } from "./session.js";
import { _resetThrottleForTests } from "./throttle.js";

describe("auth routes", () => {
  it("register sets er_session cookie and returns Me", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("INSERT INTO users")) {
        return rowsResult([{ id: USER_ID, email: "new@example.com" }]);
      }
      if (sql.includes("INSERT INTO auth_sessions")) {
        return emptyResult();
      }
      return emptyResult();
    });

    const res = await injectAuthed(pool, {
      method: "POST",
      url: "/auth/register",
      cookie: null,
      payload: { email: "New@Example.com", password: "password12" },
    });
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.json(), { id: USER_ID, email: "new@example.com" });
    const setCookie = res.headers["set-cookie"];
    assert.ok(typeof setCookie === "string" || Array.isArray(setCookie));
    const raw = Array.isArray(setCookie) ? setCookie.join("\n") : setCookie;
    assert.match(raw, new RegExp(`${SESSION_COOKIE}=`));
    assert.match(raw, /HttpOnly/i);
    assert.match(raw, /SameSite=Lax/i);
    assert.match(raw, /Max-Age=604800/i);
  });

  it("register returns 409 email_taken on unique violation", async () => {
    const pool = makePool(async (sql) => {
      if (sql.includes("INSERT INTO users")) {
        const err = Object.assign(new Error("duplicate"), { code: "23505" });
        throw err;
      }
      return emptyResult();
    });
    const res = await injectAuthed(pool, {
      method: "POST",
      url: "/auth/register",
      cookie: null,
      payload: { email: "a@b.co", password: "password12" },
    });
    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.json(), { error: "email_taken" });
  });

  it("login succeeds and rejects wrong password with same code", async () => {
    _resetThrottleForTests();
    const passwordHash = await hashPassword("password12");
    const pool = makePool(async (sql) => {
      if (sql.includes("FROM users WHERE email")) {
        return rowsResult([
          { id: USER_ID, email: USER_EMAIL, password_hash: passwordHash },
        ]);
      }
      if (sql.includes("INSERT INTO auth_sessions")) {
        return emptyResult();
      }
      return emptyResult();
    });

    const ok = await injectAuthed(pool, {
      method: "POST",
      url: "/auth/login",
      cookie: null,
      payload: { email: USER_EMAIL, password: "password12" },
    });
    assert.equal(ok.statusCode, 200);

    const bad = await injectAuthed(pool, {
      method: "POST",
      url: "/auth/login",
      cookie: null,
      payload: { email: USER_EMAIL, password: "wrong-password" },
    });
    assert.equal(bad.statusCode, 401);
    assert.deepEqual(bad.json(), { error: "invalid_credentials" });
  });

  it("login returns invalid_credentials for unknown email", async () => {
    _resetThrottleForTests();
    const pool = makePool(async (sql) => {
      if (sql.includes("FROM users WHERE email")) return emptyResult();
      return emptyResult();
    });
    const res = await injectAuthed(pool, {
      method: "POST",
      url: "/auth/login",
      cookie: null,
      payload: { email: "nobody@example.com", password: "password12" },
    });
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.json(), { error: "invalid_credentials" });
  });

  it("login throttles after repeated failures", async () => {
    _resetThrottleForTests();
    const pool = makePool(async () => emptyResult());
    for (let i = 0; i < 5; i++) {
      const res = await injectAuthed(pool, {
        method: "POST",
        url: "/auth/login",
        cookie: null,
        payload: { email: "throttle@example.com", password: "password12" },
        headers: { "x-forwarded-for": "9.9.9.9" },
      });
      assert.equal(res.statusCode, 401);
    }
    const blocked = await injectAuthed(pool, {
      method: "POST",
      url: "/auth/login",
      cookie: null,
      payload: { email: "throttle@example.com", password: "password12" },
      headers: { "x-forwarded-for": "9.9.9.9" },
    });
    assert.equal(blocked.statusCode, 429);
    assert.deepEqual(blocked.json(), { error: "too_many_attempts" });
  });

  it("stores only sha256 of the cookie token", async () => {
    let storedHash: string | undefined;
    const pool = makePool(async (sql, params) => {
      if (sql.includes("INSERT INTO users")) {
        return rowsResult([{ id: USER_ID, email: "hash@example.com" }]);
      }
      if (sql.includes("INSERT INTO auth_sessions")) {
        storedHash = params?.[0] as string;
        return emptyResult();
      }
      return emptyResult();
    });
    const res = await injectAuthed(pool, {
      method: "POST",
      url: "/auth/register",
      cookie: null,
      payload: { email: "hash@example.com", password: "password12" },
    });
    assert.equal(res.statusCode, 201);
    const setCookie = res.headers["set-cookie"];
    const raw = Array.isArray(setCookie) ? setCookie[0]! : String(setCookie);
    const match = raw.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`));
    assert.ok(match?.[1]);
    const token = match[1];
    const expected = createHash("sha256").update(token).digest("hex");
    assert.equal(storedHash, expected);
  });
});
