import { resolve } from "node:path";

export interface Config {
  databaseUrl: string;
  port: number;
  webOrigin: string | undefined;
  cookieSecure: boolean;
  sdkDistPath: string;
  rejectDevKeys: boolean;
  /** Fastify trustProxy: false | hop count. */
  trustProxy: boolean | number;
  ingestRatePerIp: number;
  ingestRatePerKey: number;
  maxChunksPerSession: number;
  maxBytesPerSession: number;
}

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  name: string,
): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`${name} must be a positive integer, got: ${raw}`);
  }
  return n;
}

/** Parse TRUST_PROXY: unset/false → false; true → 1 hop; number → hop count. */
export function parseTrustProxy(
  raw: string | undefined,
): boolean | number {
  if (raw === undefined || raw.trim() === "" || raw === "false") {
    return false;
  }
  if (raw === "true") return 1;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(
      `TRUST_PROXY must be false, true, or a positive hop count, got: ${raw}`,
    );
  }
  return n;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  const portRaw = env.PORT ?? "4000";
  const port = Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer 1–65535, got: ${portRaw}`);
  }

  const webOriginRaw = env.WEB_ORIGIN?.trim();
  const webOrigin =
    webOriginRaw && webOriginRaw.length > 0 ? webOriginRaw : undefined;

  const isProd = env.NODE_ENV === "production";
  const cookieSecure = isProd;
  const rejectDevKeys = isProd;

  const sdkDistPath = resolve(
    env.SDK_DIST_PATH?.trim() ||
      resolve(process.cwd(), "../../packages/sdk/dist/sdk.js"),
  );

  return {
    databaseUrl,
    port,
    webOrigin,
    cookieSecure,
    sdkDistPath,
    rejectDevKeys,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    ingestRatePerIp: parsePositiveInt(
      env.INGEST_RATE_PER_IP,
      120,
      "INGEST_RATE_PER_IP",
    ),
    ingestRatePerKey: parsePositiveInt(
      env.INGEST_RATE_PER_KEY,
      1200,
      "INGEST_RATE_PER_KEY",
    ),
    maxChunksPerSession: parsePositiveInt(
      env.MAX_CHUNKS_PER_SESSION,
      5_000,
      "MAX_CHUNKS_PER_SESSION",
    ),
    maxBytesPerSession: parsePositiveInt(
      env.MAX_BYTES_PER_SESSION,
      50 * 1024 * 1024,
      "MAX_BYTES_PER_SESSION",
    ),
  };
}
