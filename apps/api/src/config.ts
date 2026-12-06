export interface Config {
  databaseUrl: string;
  port: number;
  /** Temporary unauthenticated read endpoints (GET /sessions/:id/events). Remove when cookie auth lands. */
  devReadApi: boolean;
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

  return {
    databaseUrl,
    port,
    devReadApi: parseDevReadApi(env),
  };
}
