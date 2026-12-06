import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  /* config options here */
  transpilePackages: ["@errorreplay/shared"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // apps/web has its own package-lock.json; without this, Turbopack treats
    // apps/web as root and cannot follow the file: link into packages/shared.
    root: path.join(rootDir, "../.."),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
