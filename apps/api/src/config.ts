const DEFAULT_DEV_PROJECT_KEY = "pk_dev_local_0000000000000000";

export interface Config {
  databaseUrl: string;
  port: number;
  /** Temporary unauthenticated read endpoints. Remove when cookie auth lands. */
  devReadApi: boolean;
  /** Temporary project scope via public_key. Replace with owner session in auth step. */
  devProjectKey: string;
}

function parseDevReadApi(env: NodeJS.ProcessEnv): boolean {
  const raw = env.DEV_READ_API;
  if (raw !== undefined) {
    const v = raw.trim().toLowerCase();
    return v === "1" || v === "true" || v === "yes";
  }
  return env.NODE_ENV !== "production";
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

  const devProjectKey = (env.DEV_PROJECT_KEY ?? DEFAULT_DEV_PROJECT_KEY).trim();
  if (!devProjectKey) {
    throw new Error("DEV_PROJECT_KEY must be a non-empty public_key");
  }

  return {
    databaseUrl,
    port,
    devReadApi: parseDevReadApi(env),
    devProjectKey,
  };
}
