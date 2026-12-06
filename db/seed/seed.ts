import { config } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../.env") });

const DEV_EMAIL = "dev@errorreplay.local";
const DEV_PASSWORD_HASH = "!seed-no-login";
const DEV_KEY = "pk_dev_local_0000000000000000";
const ORIGINS = [
  "http://localhost:3000",
  "http://localhost:5173",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
];

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set (check db/.env)");
  process.exit(1);
}

const pool = new Pool({ connectionString: databaseUrl });

try {
  const {
    rows: [user],
  } = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash)
     VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
     RETURNING id`,
    [DEV_EMAIL, DEV_PASSWORD_HASH],
  );

  const {
    rows: [project],
  } = await pool.query<{ id: string }>(
    `INSERT INTO projects (owner_id, name, public_key, allowed_origins)
     VALUES ($1, 'Dev Project', $2, $3)
     ON CONFLICT (public_key) DO UPDATE SET allowed_origins = EXCLUDED.allowed_origins
     RETURNING id`,
    [user.id, DEV_KEY, ORIGINS],
  );

  console.log({ projectId: project.id, publicKey: DEV_KEY });
  console.log(
    `<script src="http://localhost:4000/sdk.js" data-key="${DEV_KEY}"></script>`,
  );
} finally {
  await pool.end();
}
