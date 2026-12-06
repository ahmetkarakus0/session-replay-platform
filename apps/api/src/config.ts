import { resolve } from "node:path";

export interface Config {
  databaseUrl: string;
  port: number;
  webOrigin: string | undefined;
  cookieSecure: boolean;
  sdkDistPath: string;
  rejectDevKeys: boolean;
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
  };
}
