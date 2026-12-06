/**
 * Scan stored session chunks for canary strings (masking verification).
 * Usage: yarn scan:masking <sessionId|latest> <canary…>
 * Exit 0 if none found; non-zero if a canary appears in decompressed data.
 */
import { gunzipSync } from "node:zlib";
import pg from "pg";

const { Client } = pg;

async function main(): Promise<void> {
  const [, , sessionArg, ...canaries] = process.argv;
  if (!sessionArg || canaries.length === 0) {
    console.error(
      "Usage: yarn scan:masking <sessionId|latest> <canary…>",
    );
    process.exit(2);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is required");
    process.exit(2);
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    let sessionId = sessionArg;
    if (sessionArg === "latest") {
      const { rows } = await client.query<{ id: string }>(
        `SELECT id FROM sessions ORDER BY last_seen_at DESC NULLS LAST LIMIT 1`,
      );
      const row = rows[0];
      if (!row) {
        console.error("No sessions found");
        process.exit(1);
      }
      sessionId = row.id;
      console.error(`Using latest session: ${sessionId}`);
    }

    const { rows } = await client.query<{ seq: number; data: Buffer }>(
      `SELECT seq, data FROM session_chunks WHERE session_id = $1 ORDER BY seq ASC`,
      [sessionId],
    );

    if (rows.length === 0) {
      console.error(`No chunks for session ${sessionId}`);
      process.exit(1);
    }

    let found = false;
    for (const row of rows) {
      const text = gunzipSync(row.data).toString("utf8");
      for (const canary of canaries) {
        if (text.includes(canary)) {
          console.error(`FOUND canary "${canary}" in seq=${row.seq}`);
          found = true;
        }
      }
    }

    if (found) {
      process.exit(1);
    }
    console.log(`OK: no canaries in ${rows.length} chunk(s) of ${sessionId}`);
  } finally {
    await client.end();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
