// Tiny persistence layer: caller progress + daily leaderboard.
// Callers are stored only as a salted hash of their phone number.

export interface CallerProfile {
  lastSolvedDay: number | null;
  streak: number;
  solved: number;
  bestToday?: { day: number; points: number };
}

export interface BoardEntry {
  id: string; // caller hash (never shown)
  name: string; // masked, e.g. "Detective ••42"
  points: number;
  seconds: number;
  questions: number;
}

export interface Store {
  getCaller(id: string): Promise<CallerProfile | null>;
  putCaller(id: string, p: CallerProfile): Promise<void>;
  board(day: number): Promise<BoardEntry[]>;
  putBoard(day: number, entries: BoardEntry[]): Promise<void>;
  /** Fixed-window rate limiter; returns true if allowed, false if limit exceeded. */
  allowRate?(key: string, limit: number, windowSec: number, nowMs?: number): Promise<boolean>;
}

export class MemoryStore implements Store {
  callers = new Map<string, CallerProfile>();
  boards = new Map<number, BoardEntry[]>();
  rates = new Map<string, number>();
  async getCaller(id: string) {
    return this.callers.get(id) ?? null;
  }
  async putCaller(id: string, p: CallerProfile) {
    this.callers.set(id, p);
  }
  async board(day: number) {
    return this.boards.get(day) ?? [];
  }
  async putBoard(day: number, e: BoardEntry[]) {
    this.boards.set(day, e);
  }
  async allowRate(key: string, limit: number, windowSec: number, nowMs = Date.now()) {
    const bucket = Math.floor(nowMs / (windowSec * 1000));
    const k = `${key}:${bucket}`;
    const n = this.rates.get(k) ?? 0;
    if (n >= limit) return false;
    this.rates.set(k, n + 1);
    return true;
  }
}

export class KvStore implements Store {
  constructor(private kv: KVNamespace) {}
  async getCaller(id: string) {
    return (await this.kv.get<CallerProfile>(`caller:${id}`, "json")) ?? null;
  }
  async putCaller(id: string, p: CallerProfile) {
    await this.kv.put(`caller:${id}`, JSON.stringify(p), { expirationTtl: 60 * 60 * 24 * 120 });
  }
  async board(day: number) {
    return (await this.kv.get<BoardEntry[]>(`board:${day}`, "json")) ?? [];
  }
  async putBoard(day: number, e: BoardEntry[]) {
    await this.kv.put(`board:${day}`, JSON.stringify(e), { expirationTtl: 60 * 60 * 24 * 30 });
  }
  async allowRate(key: string, limit: number, windowSec: number, nowMs = Date.now()) {
    const bucket = Math.floor(nowMs / (windowSec * 1000));
    const k = `rl:${key}:${bucket}`;
    const cur = Number((await this.kv.get(k)) ?? "0");
    if (cur >= limit) return false;
    await this.kv.put(k, String(cur + 1), { expirationTtl: windowSec + 60 });
    return true;
  }
}

export function dayNumber(d: Date): number {
  return Math.floor(d.getTime() / 86_400_000);
}

export async function hashCaller(phone: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${phone}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

export function maskName(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 2 ? `Detective ••${digits.slice(-2)}` : "Detective Anonymous";
}

/** Insert or improve an entry (one per caller name), keep top 20. */
export function mergeBoard(board: BoardEntry[], e: BoardEntry): BoardEntry[] {
  const existing = board.find((b) => b.id === e.id);
  let next = board;
  if (existing) {
    if (existing.points >= e.points) return board;
    next = board.filter((b) => b !== existing);
  }
  return [...next, e].sort((a, b) => b.points - a.points || a.seconds - b.seconds).slice(0, 20);
}
