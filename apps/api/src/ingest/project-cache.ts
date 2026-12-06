import type { Pool, PoolClient } from "../db.js";
import { findProjectByKey, type ProjectRow } from "./store.js";

const DEFAULT_TTL_MS = 30_000;

interface CacheEntry {
  project: ProjectRow | null;
  expiresAt: number;
  publicKey: string;
}

/**
 * Short-lived in-process cache for `findProjectByKey`.
 * Not shared across instances; PATCH should invalidate by public key.
 */
export class ProjectCache {
  private readonly ttlMs: number;
  private readonly byKey = new Map<string, CacheEntry>();
  /** project id → publicKey (for invalidation after PATCH). */
  private readonly idToKey = new Map<string, string>();

  constructor(ttlMs = DEFAULT_TTL_MS) {
    this.ttlMs = ttlMs;
  }

  async get(
    db: Pool | PoolClient,
    publicKey: string,
    now = Date.now(),
  ): Promise<ProjectRow | null> {
    const cached = this.byKey.get(publicKey);
    if (cached && cached.expiresAt > now) {
      return cached.project;
    }

    const project = await findProjectByKey(db, publicKey);
    this.byKey.set(publicKey, {
      project,
      expiresAt: now + this.ttlMs,
      publicKey,
    });
    if (project) {
      this.idToKey.set(project.id, publicKey);
    }
    return project;
  }

  /** Drop cache entry for a project (call after PATCH). */
  invalidateByProjectId(projectId: string): void {
    const key = this.idToKey.get(projectId);
    if (key) {
      this.byKey.delete(key);
      this.idToKey.delete(projectId);
    }
  }

  invalidateByPublicKey(publicKey: string): void {
    const entry = this.byKey.get(publicKey);
    if (entry?.project) {
      this.idToKey.delete(entry.project.id);
    }
    this.byKey.delete(publicKey);
  }

  clear(): void {
    this.byKey.clear();
    this.idToKey.clear();
  }
}

/** Shared process-wide cache used by ingest + projects routes. */
export const projectCache = new ProjectCache();
