import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type {
  CreateProjectRequest,
  ProjectDTO,
  ProjectListResponse,
  UpdateProjectRequest,
} from "@errorreplay/shared";
import { z } from "zod";
import type { Pool } from "../db.js";
import { assertJsonMutation } from "../auth/csrf.js";
import { requireUser } from "../auth/require-user.js";
import { projectCache } from "../ingest/project-cache.js";
import { generatePublicKey } from "./key.js";
import { normalizeOrigins } from "./origins.js";

export interface ProjectsRouteOpts {
  pool: Pool;
  webOrigin?: string | undefined;
}

const projectIdSchema = z.uuid();

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  allowedOrigins: z.array(z.string()).max(20).optional(),
}) as z.ZodType<CreateProjectRequest>;

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    allowedOrigins: z.array(z.string()).max(20).optional(),
  })
  .refine(
    (v) => v.name !== undefined || v.allowedOrigins !== undefined,
    "empty",
  ) as z.ZodType<UpdateProjectRequest>;

function rowToDto(row: {
  id: string;
  name: string;
  public_key: string;
  allowed_origins: string[];
}): ProjectDTO {
  return {
    id: row.id,
    name: row.name,
    publicKey: row.public_key,
    allowedOrigins: row.allowed_origins,
  };
}

async function insertProject(
  pool: Pool,
  ownerId: string,
  name: string,
  origins: string[],
): Promise<ProjectDTO> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const publicKey = generatePublicKey();
    try {
      const { rows } = await pool.query<{
        id: string;
        name: string;
        public_key: string;
        allowed_origins: string[];
      }>(
        `INSERT INTO projects (owner_id, name, public_key, allowed_origins)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, public_key, allowed_origins`,
        [ownerId, name, publicKey, origins],
      );
      const row = rows[0];
      if (!row) throw new Error("insert returned no row");
      return rowToDto(row);
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "23505"
      ) {
        continue; // public_key collision — retry
      }
      throw err;
    }
  }
  throw new Error("failed to allocate unique public_key");
}

export const projectsRoutes: FastifyPluginAsync<ProjectsRouteOpts> = async (
  app,
  opts,
) => {
  const { pool, webOrigin } = opts;
  const auth = requireUser(pool);

  app.get(
    "/projects",
    { preHandler: auth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user!;
      const { rows } = await pool.query<{
        id: string;
        name: string;
        public_key: string;
        allowed_origins: string[];
      }>(
        `SELECT id, name, public_key, allowed_origins
         FROM projects
         WHERE owner_id = $1
         ORDER BY created_at DESC`,
        [user.id],
      );
      const body: ProjectListResponse = {
        projects: rows.map(rowToDto),
      };
      return reply.code(200).send(body);
    },
  );

  app.post(
    "/projects",
    { preHandler: auth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (!assertJsonMutation(request, reply, webOrigin)) return;
      const user = request.user!;

      const parsed = createSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_input" });
      }

      let origins: string[] = [];
      if (parsed.data.allowedOrigins !== undefined) {
        const norm = normalizeOrigins(parsed.data.allowedOrigins);
        if (!norm.ok) {
          return reply
            .code(400)
            .send({ error: "invalid_origin", value: norm.invalid });
        }
        origins = norm.origins;
      }

      const dto = await insertProject(
        pool,
        user.id,
        parsed.data.name,
        origins,
      );
      return reply.code(201).send(dto);
    },
  );

  app.get(
    "/projects/:id",
    { preHandler: auth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user!;
      const idParam = (request.params as { id?: string }).id;
      const parsedId = projectIdSchema.safeParse(idParam);
      if (!parsedId.success) {
        return reply.code(400).send({ error: "invalid_project_id" });
      }

      const { rows } = await pool.query<{
        id: string;
        name: string;
        public_key: string;
        allowed_origins: string[];
      }>(
        `SELECT id, name, public_key, allowed_origins
         FROM projects
         WHERE id = $1 AND owner_id = $2`,
        [parsedId.data, user.id],
      );
      const row = rows[0];
      if (!row) {
        return reply.code(404).send({ error: "not_found" });
      }
      return reply.code(200).send(rowToDto(row));
    },
  );

  app.patch(
    "/projects/:id",
    { preHandler: auth },
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (!assertJsonMutation(request, reply, webOrigin)) return;
      const user = request.user!;
      const idParam = (request.params as { id?: string }).id;
      const parsedId = projectIdSchema.safeParse(idParam);
      if (!parsedId.success) {
        return reply.code(400).send({ error: "invalid_project_id" });
      }

      const parsed = updateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_input" });
      }

      let origins: string[] | undefined;
      if (parsed.data.allowedOrigins !== undefined) {
        const norm = normalizeOrigins(parsed.data.allowedOrigins);
        if (!norm.ok) {
          return reply
            .code(400)
            .send({ error: "invalid_origin", value: norm.invalid });
        }
        origins = norm.origins;
      }

      const { rows } = await pool.query<{
        id: string;
        name: string;
        public_key: string;
        allowed_origins: string[];
      }>(
        `UPDATE projects
         SET name = COALESCE($3, name),
             allowed_origins = COALESCE($4, allowed_origins)
         WHERE id = $1 AND owner_id = $2
         RETURNING id, name, public_key, allowed_origins`,
        [
          parsedId.data,
          user.id,
          parsed.data.name ?? null,
          origins ?? null,
        ],
      );
      const row = rows[0];
      if (!row) {
        return reply.code(404).send({ error: "not_found" });
      }
      projectCache.invalidateByProjectId(parsedId.data);
      projectCache.invalidateByPublicKey(row.public_key);
      return reply.code(200).send(rowToDto(row));
    },
  );
};
