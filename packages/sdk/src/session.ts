export const SESSION_STORAGE_KEY = "er_session";
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

export interface SessionState {
  id: string;
  /** Next seq to assign (0-based). Incremented only after a successful ack. */
  seq: number;
  startedAt: number;
  lastActivity: number;
  /** True once seq 0 has been successfully ingested. */
  acked0: boolean;
}

export interface SessionStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SessionManagerOptions {
  storage?: SessionStore | null;
  now?: () => number;
  idleTimeoutMs?: number;
  createId?: () => string;
}

class MemoryStore implements SessionStore {
  private data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }
}

function trySessionStorage(): SessionStore | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const probe = "__er_probe__";
    sessionStorage.setItem(probe, "1");
    sessionStorage.removeItem(probe);
    return sessionStorage;
  } catch {
    return null;
  }
}

/** UUID v4; prefers `crypto.randomUUID`, falls back to Math.random. */
export function createSessionId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    /* fall through */
  }
  return uuidV4Fallback();
}

function uuidV4Fallback(): string {
  // RFC 4122 variant bits without crypto
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isValidState(value: unknown): value is SessionState {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.seq === "number" &&
    Number.isFinite(v.seq) &&
    v.seq >= 0 &&
    typeof v.startedAt === "number" &&
    typeof v.lastActivity === "number" &&
    typeof v.acked0 === "boolean"
  );
}

export class SessionManager {
  private readonly storage: SessionStore;
  private readonly now: () => number;
  private readonly idleTimeoutMs: number;
  private readonly createId: () => string;
  private state: SessionState;

  constructor(opts: SessionManagerOptions = {}) {
    this.storage = opts.storage ?? trySessionStorage() ?? new MemoryStore();
    this.now = opts.now ?? (() => Date.now());
    this.idleTimeoutMs = opts.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
    this.createId = opts.createId ?? createSessionId;
    this.state = this.loadOrCreate();
  }

  getState(): SessionState {
    return { ...this.state };
  }

  get id(): string {
    return this.state.id;
  }

  get seq(): number {
    return this.state.seq;
  }

  get startedAt(): number {
    return this.state.startedAt;
  }

  get acked0(): boolean {
    return this.state.acked0;
  }

  /** Touch activity clock; rotate if idle timeout exceeded. Returns true if rotated. */
  touch(): boolean {
    const t = this.now();
    if (t - this.state.lastActivity > this.idleTimeoutMs) {
      this.rotate();
      return true;
    }
    this.state.lastActivity = t;
    this.persist();
    return false;
  }

  /** Force a brand-new session (new id, seq 0). */
  rotate(): void {
    const t = this.now();
    this.state = {
      id: this.createId(),
      seq: 0,
      startedAt: t,
      lastActivity: t,
      acked0: false,
    };
    this.persist();
  }

  /** Mark the given seq as successfully ingested; advances next seq. */
  ack(seq: number): void {
    if (seq !== this.state.seq) return;
    if (seq === 0) this.state.acked0 = true;
    this.state.seq = seq + 1;
    this.state.lastActivity = this.now();
    this.persist();
  }

  private loadOrCreate(): SessionState {
    const raw = this.storage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isValidState(parsed)) {
          const t = this.now();
          if (t - parsed.lastActivity <= this.idleTimeoutMs) {
            return { ...parsed };
          }
        }
      } catch {
        /* corrupt → new session */
      }
    }
    const t = this.now();
    const fresh: SessionState = {
      id: this.createId(),
      seq: 0,
      startedAt: t,
      lastActivity: t,
      acked0: false,
    };
    this.write(fresh);
    return fresh;
  }

  private persist(): void {
    this.write(this.state);
  }

  private write(state: SessionState): void {
    try {
      this.storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* quota / private mode — keep in-memory state */
    }
  }
}
