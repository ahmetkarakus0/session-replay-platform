#!/usr/bin/env node
/**
 * Run type-check / test / lint across packages sequentially.
 * Usage (from repo root): node scripts/check-all.mjs
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const steps = [
  { cwd: "packages/shared", cmd: "yarn", args: ["tsc", "--noEmit"], optional: true },
  { cwd: "packages/sdk", cmd: "yarn", args: ["type-check"] },
  { cwd: "packages/sdk", cmd: "yarn", args: ["test"] },
  { cwd: "apps/api", cmd: "yarn", args: ["type-check"] },
  { cwd: "apps/api", cmd: "yarn", args: ["test"] },
  { cwd: "apps/web", cmd: "npm", args: ["run", "lint"] },
  { cwd: "apps/web", cmd: "npm", args: ["run", "build"] },
];

let failed = false;
for (const step of steps) {
  const label = `${step.cwd}: ${step.cmd} ${step.args.join(" ")}`;
  console.log(`\n==> ${label}`);
  const result = spawnSync(step.cmd, step.args, {
    cwd: join(root, step.cwd),
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0) {
    if (step.optional) {
      console.warn(`(optional step failed, continuing): ${label}`);
      continue;
    }
    console.error(`FAILED: ${label}`);
    failed = true;
    break;
  }
}

process.exit(failed ? 1 : 0);
