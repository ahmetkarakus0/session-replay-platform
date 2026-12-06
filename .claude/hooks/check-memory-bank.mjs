// Stop hook: if code was edited this turn but no CLAUDE.md was touched, block once
// and tell Claude to run the update-memory-bank skill.
import { readFileSync } from "node:fs";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}

// Already continued once because of this hook: never loop.
if (input.stop_hook_active) process.exit(0);
if (!input.transcript_path) process.exit(0);

let lines = [];
try {
  lines = readFileSync(input.transcript_path, "utf8").split("\n").filter(Boolean);
} catch {
  process.exit(0);
}

const entries = [];
for (const l of lines) {
  try {
    entries.push(JSON.parse(l));
  } catch {
    /* skip */
  }
}

const isRealUserPrompt = (e) => {
  if (e.type !== "user" || !e.message) return false;
  const c = e.message.content;
  if (typeof c === "string") return true;
  return Array.isArray(c) && c.some((b) => b.type === "text");
};

let start = 0;
for (let i = entries.length - 1; i >= 0; i--) {
  if (isRealUserPrompt(entries[i])) {
    start = i;
    break;
  }
}

const EDIT_TOOLS = new Set(["Edit", "Write", "NotebookEdit", "MultiEdit"]);
const codeEdits = [];
let touchedMemory = false;
let ranSkill = false;

for (const e of entries.slice(start)) {
  if (e.type !== "assistant" || !Array.isArray(e.message?.content)) continue;
  for (const b of e.message.content) {
    if (b.type !== "tool_use") continue;
    if (b.name === "Skill" && String(b.input?.skill ?? "").includes("update-memory-bank")) {
      ranSkill = true;
    }
    if (!EDIT_TOOLS.has(b.name)) continue;
    const p = String(b.input?.file_path ?? b.input?.notebook_path ?? "").replace(/\\/g, "/");
    if (!p) continue;
    if (p.endsWith("/CLAUDE.md")) {
      touchedMemory = true;
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs|sql|json|css)$/.test(p) && !p.includes("/.claude/")) {
      codeEdits.push(p);
    }
  }
}

if (codeEdits.length === 0 || touchedMemory || ranSkill) process.exit(0);

process.stdout.write(
  JSON.stringify({
    decision: "block",
    reason:
      "Code files were edited but no CLAUDE.md was updated. Run the `update-memory-bank` skill now: log core/logic changes in the affected folder's CLAUDE.md, or reply 'No CLAUDE.md update needed: <reason>' if the change is UI-only or non-logic.",
  }),
);
