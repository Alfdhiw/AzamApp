import { api } from './api';
import { storage } from './utils/storage';
import { dateKeyAddDays } from './utils/dateKeys';

export type PrayerName = 'Subuh' | 'Zuhur' | 'Asar' | 'Magrib' | 'Isya';
export const PRAYER_NAMES: PrayerName[] = ['Subuh', 'Zuhur', 'Asar', 'Magrib', 'Isya'];

export type ProgressLevel = {
  name: string;
  days: number;
  icon: string;
  unlocked: boolean;
};

export type ProgressData = {
  today?: string[];
  date?: string;
  calendar?: Record<string, string[]>;
  recent?: Record<string, string[]>;
  completed_dates?: string[];
  total?: number;
  complete_days?: number;
  streak?: number;
  best?: number;
  levels?: ProgressLevel[];
  [key: string]: any;
};

export type ProgressSummaryCache = {
  completedDates: string[];
  streak: number;
  best: number;
  total: number;
  completeDays: number;
  levels: ProgressLevel[];
  updatedAt: string;
};

export type PendingCheckin = {
  date: string;
  prayer: PrayerName;
  completed: boolean;
  updatedAt: number;
  /** Local-only snapshot used to recalculate full-day statistics offline. */
  basePrayers?: PrayerName[];
};

const queueKey = (userId: string) => `checkin-queue:${userId}`;
const progressKey = (userId: string, month: string) => `progress-cache:${userId}:${month}`;
const summaryKey = (userId: string) => `progress-summary:${userId}`;
const syncLocks = new Map<string, Promise<SyncResult>>();

export type SyncResult = { synced: number; pending: number; error?: boolean };

const LEVELS: Omit<ProgressLevel, 'unlocked'>[] = [
  { name: 'Awan', days: 1, icon: 'cloud' },
  { name: 'Bintang', days: 7, icon: 'star' },
  { name: 'Purnama', days: 30, icon: 'moon' },
  { name: 'Syams', days: 100, icon: 'sunny' },
];

function sameCheckin(a: Pick<PendingCheckin, 'date' | 'prayer'>, b: Pick<PendingCheckin, 'date' | 'prayer'>) {
  return a.date === b.date && a.prayer === b.prayer;
}

function isPendingCheckin(value: any): value is PendingCheckin {
  return !!value && typeof value.date === 'string' && PRAYER_NAMES.includes(value.prayer)
    && typeof value.completed === 'boolean' && typeof value.updatedAt === 'number';
}

function normalizePrayers(value: unknown): PrayerName[] {
  const names = new Set(Array.isArray(value) ? value : []);
  return PRAYER_NAMES.filter(name => names.has(name));
}

function isCompleteDay(value: unknown): boolean {
  return normalizePrayers(value).length === PRAYER_NAMES.length;
}

function normalizeCompletedDates(value: unknown): string[] {
  return [...new Set(Array.isArray(value) ? value.filter(item => typeof item === 'string') : [])].sort();
}

export function calculateProgressStats(completedDates: string[], today: string) {
  const full = new Set(normalizeCompletedDates(completedDates));
  let cursor = full.has(today) ? today : dateKeyAddDays(today, -1);
  let streak = 0;
  while (full.has(cursor)) {
    streak += 1;
    cursor = dateKeyAddDays(cursor, -1);
  }

  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const value of [...full].sort()) {
    run = previous && value === dateKeyAddDays(previous, 1) ? run + 1 : 1;
    best = Math.max(best, run);
    previous = value;
  }

  const levels = LEVELS.map(level => ({ ...level, unlocked: best >= level.days }));
  return { streak, best, completeDays: full.size, levels };
}

export function summaryFromProgress(value: ProgressData, updatedAt = new Date().toISOString()): ProgressSummaryCache {
  const completedDates = normalizeCompletedDates(value.completed_dates);
  const stats = calculateProgressStats(completedDates, value.date || new Date().toISOString().slice(0, 10));
  return {
    completedDates,
    streak: stats.streak,
    best: stats.best,
    total: Number(value.total || 0),
    completeDays: stats.completeDays,
    levels: value.levels?.length ? value.levels : stats.levels,
    updatedAt,
  };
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
  next.push({
    ...input,
    updatedAt,
    // Keep the earliest known base for a date/prayer so repeated offline taps
    // can be replayed against the same server snapshot.
    basePrayers: previous?.basePrayers || input.basePrayers,
  });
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

export async function cacheProgressSummary(userId: string, value: ProgressData) {
  await storage.setItem(summaryKey(userId), summaryFromProgress(value) as any);
}

export async function loadCachedProgressSummary(userId: string): Promise<ProgressSummaryCache | null> {
  const value = await storage.getItem<any>(summaryKey(userId), null);
  return value && typeof value === 'object' ? value as ProgressSummaryCache : null;
}

function updatePrayerList(list: string[] | undefined, prayer: PrayerName, completed: boolean) {
  const next = normalizePrayers(list);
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
  basePrayers?: PrayerName[],
): ProgressData {
  const value = current || { today: [], date: today, recent: {}, calendar: {}, completed_dates: [], total: 0, complete_days: 0 };
  const calendar = { ...(value.calendar || {}) };
  const knownDay = Array.isArray(calendar[date]) || (date === today && Array.isArray(value.today));
  const previous = knownDay ? normalizePrayers(calendar[date] || (date === today ? value.today : [])) : normalizePrayers(basePrayers);
  const nextForDate = updatePrayerList(previous, prayer, completed);
  calendar[date] = nextForDate;

  const recent = { ...(value.recent || {}) };
  recent[date] = nextForDate;
  const oldCompleted = previous.includes(prayer);
  const total = Math.max(0, Number(value.total || 0) + (oldCompleted === completed ? 0 : completed ? 1 : -1));
  const completedDates = new Set(normalizeCompletedDates(value.completed_dates));
  const wasFull = knownDay ? isCompleteDay(previous) : completedDates.has(date);
  const isFull = isCompleteDay(nextForDate);
  if (wasFull && !isFull) completedDates.delete(date);
  if (!wasFull && isFull) completedDates.add(date);
  const completed_dates = [...completedDates].sort();
  const stats = calculateProgressStats(completed_dates, today);

  return {
    ...value,
    today: date === today ? nextForDate : value.today || [],
    calendar,
    recent,
    completed_dates,
    total,
    complete_days: stats.completeDays,
    streak: stats.streak,
    best: stats.best,
    levels: stats.levels,
    date: value.date || today,
  };
}

export function applyPendingCheckins(value: ProgressData | undefined, pending: PendingCheckin[], today: string): ProgressData | undefined {
  return [...pending].sort((a, b) => a.updatedAt - b.updatedAt).reduce<ProgressData | undefined>(
    (current, item) => applyLocalCheckin(current, item.date, item.prayer, item.completed, today, item.basePrayers),
    value,
  );
}

async function syncNow(userId: string): Promise<SyncResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced: 0, pending: (await readPendingCheckins(userId)).length };
  }

  const initial = await readPendingCheckins(userId);
  if (!initial.length) return { synced: 0, pending: 0 };

  const synced = new Map<string, number>();
  let syncedCount = 0;
  let failed = false;
  for (const item of initial) {
    try {
      // Internal basePrayers is intentionally excluded from the API payload.
      await api('/checkins', { date: item.date, prayer: item.prayer, completed: item.completed }, 'PUT', 5000);
      synced.set(`${item.date}:${item.prayer}`, item.updatedAt);
      syncedCount += 1;
    } catch {
      failed = true;
    }
  }

  const latest = await readPendingCheckins(userId);
  const remaining = latest.filter(item => {
    const syncedAt = synced.get(`${item.date}:${item.prayer}`);
    return syncedAt === undefined || item.updatedAt > syncedAt;
  });
  await storage.setItem(queueKey(userId), remaining as any);
  return { synced: syncedCount, pending: remaining.length, error: failed && remaining.length > 0 };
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
