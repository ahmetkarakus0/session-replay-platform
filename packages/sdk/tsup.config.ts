import { defineConfig } from "tsup";

export default defineConfig({
  entry: { sdk: "src/index.ts" },
  format: ["iife"],
  globalName: "ErrorReplay",
  minify: true,
  platform: "browser",
  target: "es2018",
  outDir: "dist",
  clean: true,
  noExternal: ["@errorreplay/shared", "@rrweb/record"],
  dts: false,
  sourcemap: false,
  // tsup defaults IIFE to `*.global.js`; we want a stable `sdk.js` for the script tag.
  outExtension() {
    return { js: ".js" };
  },
});
