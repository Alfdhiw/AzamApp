import { api } from './api';
import { storage } from './utils/storage';

export type PrayerName = 'Subuh' | 'Zuhur' | 'Asar' | 'Magrib' | 'Isya';

export type PendingCheckin = {
  date: string;
  prayer: PrayerName;
  completed: boolean;
  updatedAt: number;
};

type ProgressData = {
  today?: string[];
  date?: string;
  calendar?: Record<string, string[]>;
  recent?: Record<string, string[]>;
  total?: number;
  complete_days?: number;
  [key: string]: any;
};

const queueKey = (userId: string) => `checkin-queue:${userId}`;
const progressKey = (userId: string, month: string) => `progress-cache:${userId}:${month}`;
const syncLocks = new Map<string, Promise<SyncResult>>();

export type SyncResult = { synced: number; pending: number };

function sameCheckin(a: Pick<PendingCheckin, 'date' | 'prayer'>, b: Pick<PendingCheckin, 'date' | 'prayer'>) {
  return a.date === b.date && a.prayer === b.prayer;
}

function isPendingCheckin(value: any): value is PendingCheckin {
  return !!value && typeof value.date === 'string' && typeof value.prayer === 'string'
    && typeof value.completed === 'boolean' && typeof value.updatedAt === 'number';
}

export async function readPendingCheckins(userId: string): Promise<PendingCheckin[]> {
  const value = await storage.getItem<any>(queueKey(userId), []);
  return Array.isArray(value) ? value.filter(isPendingCheckin) : [];
}

export async function enqueueCheckin(userId: string, input: Omit<PendingCheckin, 'updatedAt'>) {
  const current = await readPendingCheckins(userId);
  const previous = current.find(item => sameCheckin(item, input));
  const updatedAt = Math.max(Date.now(), (previous?.updatedAt || 0) + 1);
  const next = current.filter(item => !sameCheckin(item, input));
  next.push({ ...input, updatedAt });
  const stored = await storage.setItem(queueKey(userId), next as any);
  if (!stored) throw new Error('Catatan salat belum dapat disimpan di perangkat.');
}

export async function cacheProgress(userId: string, month: string, value: ProgressData) {
  await storage.setItem(progressKey(userId, month), value as any);
}

export async function loadCachedProgress(userId: string, month: string): Promise<ProgressData | null> {
  const value = await storage.getItem<any>(progressKey(userId, month), null);
  return value && typeof value === 'object' ? value as ProgressData : null;
}

function updatePrayerList(list: string[] | undefined, prayer: PrayerName, completed: boolean) {
  const next = Array.isArray(list) ? [...list] : [];
  const index = next.indexOf(prayer);
  if (completed && index === -1) next.push(prayer);
  if (!completed && index !== -1) next.splice(index, 1);
  return next;
}

/** Applies an offline change to the same shape returned by GET /progress. */
export function applyLocalCheckin(
  current: ProgressData | undefined,
  date: string,
  prayer: PrayerName,
  completed: boolean,
  today: string,
): ProgressData {
  const value = current || { today: [], date: today, recent: {}, calendar: {}, total: 0, complete_days: 0 };
  const calendar = { ...(value.calendar || {}) };
  const previous = calendar[date] || (date === today ? value.today || [] : []);
  const nextForDate = updatePrayerList(previous, prayer, completed);
  calendar[date] = nextForDate;

  const recent = { ...(value.recent || {}) };
  recent[date] = nextForDate;
  const oldCompleted = previous.includes(prayer);
  const total = Math.max(0, Number(value.total || 0) + (oldCompleted === completed ? 0 : completed ? 1 : -1));
  const completeDays = Object.values(calendar).filter(names => names.length === 5).length;

  return {
    ...value,
    today: date === today ? nextForDate : value.today || [],
    calendar,
    recent,
    total,
    complete_days: completeDays,
    date: value.date || today,
  };
}

export function applyPendingCheckins(value: ProgressData | undefined, pending: PendingCheckin[], today: string): ProgressData | undefined {
  return pending.reduce<ProgressData | undefined>(
    (current, item) => applyLocalCheckin(current, item.date, item.prayer, item.completed, today),
    value,
  );
}

async function syncNow(userId: string): Promise<SyncResult> {
  // On web, avoid waiting for a request timeout when the browser already knows it is offline.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced: 0, pending: (await readPendingCheckins(userId)).length };
  }

  const initial = await readPendingCheckins(userId);
  if (!initial.length) return { synced: 0, pending: 0 };

  const synced = new Map<string, number>();
  let syncedCount = 0;
  for (const item of initial) {
    try {
      // PUT /checkins is idempotent, so retrying after a timeout is safe.
      await api('/checkins', { date: item.date, prayer: item.prayer, completed: item.completed }, 'PUT', 5000);
      synced.set(`${item.date}:${item.prayer}`, item.updatedAt);
      syncedCount += 1;
    } catch {
      // Keep failed items for the next retry. Automatic retries are silent.
    }
  }

  // Merge with the latest queue so a tap made during sync cannot be overwritten.
  const latest = await readPendingCheckins(userId);
  const remaining = latest.filter(item => {
    const syncedAt = synced.get(`${item.date}:${item.prayer}`);
    return syncedAt === undefined || item.updatedAt > syncedAt;
  });
  await storage.setItem(queueKey(userId), remaining as any);
  return { synced: syncedCount, pending: remaining.length };
}

export function syncPendingCheckins(userId: string): Promise<SyncResult> {
  const existing = syncLocks.get(userId);
  if (existing) return existing;
  const task = syncNow(userId).finally(() => {
    if (syncLocks.get(userId) === task) syncLocks.delete(userId);
  });
  syncLocks.set(userId, task);
  return task;
}
