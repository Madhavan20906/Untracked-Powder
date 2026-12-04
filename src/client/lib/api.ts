import type { ArchiveDay, DayData, InitResponse, LbRow, RunError, RunResult, StreakRow, WeekRow } from '../../shared/api.ts';

export class HttpError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body: unknown) {
    super(`HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new HttpError(res.status, body);
  return body as T;
}
const post = <T>(path: string, body?: unknown) =>
  call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });

export const api = {
  init: () => call<InitResponse>('/api/init'),
  run: (cols: number[], rewinds: number) => post<RunResult>('/api/run', { cols, rewinds }),
  share: () => post<{ mode?: 'user' | 'app'; already?: boolean; error?: string }>('/api/share'),
  subscribe: () => post<{ ok: boolean }>('/api/subscribe'),
  onboarded: () => post<{ ok: boolean }>('/api/onboarded'),
  leaderboard: (kind: 'today' | 'week' | 'streaks') => call<{ rows: LbRow[] | StreakRow[] | WeekRow[] }>(`/api/leaderboard?kind=${kind}`),
  archive: () => call<{ days: ArchiveDay[] }>('/api/archive'),
  day: (dayId: string) => call<DayData>(`/api/day/${dayId}`),
};

export function runError(e: unknown): RunError | null {
  if (e instanceof HttpError && e.body && typeof e.body === 'object' && 'error' in e.body) return e.body as RunError;
  return null;
}
