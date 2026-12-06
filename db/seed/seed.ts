import { config } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hash } from "@node-rs/argon2";
import { Pool } from "pg";

config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../.env") });

const DEV_EMAIL = "dev@errorreplay.local";
const DEV_KEY = "pk_dev_local_0000000000000000";
const DEFAULT_DEV_PASSWORD = "devpassword";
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

const passwordFromEnv = process.env.SEED_DEV_PASSWORD?.trim();
if (!passwordFromEnv && process.env.NODE_ENV === "production") {
  console.error(
    "SEED_DEV_PASSWORD is required when NODE_ENV=production (refusing default)",
  );
  process.exit(1);
}
const seedPassword = passwordFromEnv || DEFAULT_DEV_PASSWORD;

const pool = new Pool({ connectionString: databaseUrl });

try {
  const passwordHash = await hash(seedPassword);

  const {
    rows: [user],
  } = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash)
     VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
     RETURNING id`,
    [DEV_EMAIL, passwordHash],
  );

  const {
    rows: [project],
  } = await pool.query<{ id: string }>(
    `INSERT INTO projects (owner_id, name, public_key, allowed_origins)
     VALUES ($1, 'Dev Project', $2, $3)
     ON CONFLICT (public_key) DO UPDATE SET
       allowed_origins = EXCLUDED.allowed_origins,
       owner_id = EXCLUDED.owner_id
     RETURNING id`,
    [user.id, DEV_KEY, ORIGINS],
  );

  console.log({
    projectId: project.id,
    publicKey: DEV_KEY,
    email: DEV_EMAIL,
    password: passwordFromEnv ? "(from SEED_DEV_PASSWORD)" : DEFAULT_DEV_PASSWORD,
  });
  console.log(
    `<script src="http://localhost:4000/sdk.js" data-key="${DEV_KEY}"></script>`,
  );
} finally {
  await pool.end();
}
