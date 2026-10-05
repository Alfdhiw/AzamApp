import { Platform } from 'react-native';
import { storage } from './utils/storage';

export type AlarmRepeat = 'once' | 'daily' | 'weekly';
export type Alarm = {
  id: string; label: string; time: string; repeat: AlarmRepeat; date: string | null; weekdays: number[];
  enabled: boolean; phrase: string; snooze_minutes: number; timezone?: string; custom_audio_uri?: string | null; server_synced?: boolean; created_at?: string; updated_at?: string;
};
export const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export const CHANNEL = 'alarms-dhikr-v2';
export const SILENT_CHANNEL = 'alarms-dhikr-tts-v1';
const SOUND = 'dzikir_alarm.mp3';
const LEGACY_CHANNEL = 'alarms';
const LEGACY_MAP_KEY = 'alarm-notification-map';
const mapKey = (userId: string) => `alarm-notification-map:${userId}`;
const snoozeKey = (userId: string) => `alarm-snooze-notification-map:${userId}`;

/** IANA timezone used by the device scheduler and sent with alarm mutations. */
export function deviceTimezone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'; }
  catch { return 'Asia/Jakarta'; }
}

export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const showTime = (time: string) => time.replace(':', '.');
export function describeRepeat(a: Pick<Alarm, 'repeat' | 'date' | 'weekdays'>) {
  if (a.repeat === 'daily') return 'Setiap hari';
  if (a.repeat === 'weekly') {
    const days = [...a.weekdays].sort();
    if (days.length === 7) return 'Setiap hari';
    if (days.join() === '1,2,3,4,5') return 'Hari kerja';
    if (days.join() === '0,6') return 'Akhir pekan';
    return days.map(d => DAY_SHORT[d]).join(', ');
  }
  if (!a.date) return 'Sekali';
  const date = new Date(`${a.date}T12:00:00`);
  const today = localDay(); const tomorrow = localDay(new Date(Date.now() + 86400000));
  const prefix = a.date === today ? 'Hari ini' : a.date === tomorrow ? 'Besok' : date.toLocaleDateString('id-ID', { weekday: 'long' });
  return `${prefix}, ${date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
/** Next moment this alarm rings in the device's local time, or null when a one-time alarm has passed. */
export function nextFire(a: Pick<Alarm, 'repeat' | 'date' | 'weekdays' | 'time'>, now = new Date()): Date | null {
  const [h, m] = a.time.split(':').map(Number);
  if (a.repeat === 'once') { if (!a.date) return null; const d = new Date(`${a.date}T${a.time}:00`); return d > now ? d : null; }
  for (let offset = 0; offset < 8; offset++) {
    const d = new Date(now); d.setDate(now.getDate() + offset); d.setHours(h, m, 0, 0);
    if (d <= now) continue;
    if (a.repeat === 'daily' || a.weekdays.includes(d.getDay())) return d;
  }
  return null;
}
export function untilText(target: Date, now = new Date()) {
  const minutes = Math.max(0, Math.round((target.getTime() - now.getTime()) / 60000));
  if (minutes < 1) return 'kurang dari semenit';
  const days = Math.floor(minutes / 1440); const hours = Math.floor((minutes % 1440) / 60); const mins = minutes % 60;
  if (days > 0) return `${days} hari ${hours} jam`;
  if (hours > 0) return `${hours} jam ${mins} menit`;
  return `${mins} menit`;
}
export function soonest(alarms: Alarm[] | undefined, now = new Date()) {
  let best: { alarm: Alarm; at: Date } | null = null;
  for (const alarm of alarms || []) {
    if (!alarm.enabled) continue;
    const at = nextFire(alarm, now);
    if (at && (!best || at < best.at)) best = { alarm, at };
  }
  return best;
}

const content = (n: any, a: Alarm, snoozed = false, silent = false) => ({
  title: snoozed ? `${a.label} · ditunda` : a.label,
  body: `${showTime(a.time)} · Ucapkan “${a.phrase}”, lalu buka Azam untuk mematikan.`,
  sound: silent ? undefined : SOUND, data: { type: 'alarm', alarmId: a.id, snoozed }, categoryIdentifier: 'alarm',
  priority: n.AndroidNotificationPriority.MAX, interruptionLevel: 'timeSensitive' as const, sticky: true, autoDismiss: false, vibrate: [0, 500, 500, 500],
});
async function prepare(n: any, silent = false) {
  if (Platform.OS === 'android') {
    const channel = silent ? SILENT_CHANNEL : CHANNEL;
    await n.setNotificationChannelAsync(channel, { name: silent ? 'Alarm dzikir · TTS' : 'Alarm dzikir', importance: n.AndroidImportance.MAX, sound: silent ? null : SOUND, vibrationPattern: [0, 500, 500, 500], bypassDnd: !silent, lockscreenVisibility: n.AndroidNotificationVisibility.PUBLIC, enableVibrate: !silent });
    // Android does not allow changing an existing channel's sound.
    await n.deleteNotificationChannelAsync(LEGACY_CHANNEL).catch(() => {});
  }
  await n.setNotificationCategoryAsync('alarm', [
    { identifier: 'snooze', buttonTitle: 'Tunda', options: { opensAppToForeground: false } },
    { identifier: 'dismiss', buttonTitle: 'Matikan', options: { opensAppToForeground: false } },
  ]);
}
async function scheduleOne(n: any, a: Alarm, silent = false, expiresAt?: number | null): Promise<string[]> {
  const [hour, minute] = a.time.split(':').map(Number); const T = n.SchedulableTriggerInputTypes;
  const channelId = silent ? SILENT_CHANNEL : CHANNEL;
  if (expiresAt !== undefined) {
    if (!expiresAt || expiresAt <= Date.now()) return [];
    const ids: string[] = [];
    let cursor = new Date();
    const horizon = Math.min(expiresAt, Date.now() + 14 * 86400000);
    // Finite dates, not indefinite OS repeats: even Expo Go/fallback cannot ring
    // after Pro expires while JS is closed. Native handles longer offline recurrence.
    for (let count = 0; count < 14; count++) {
      const date = nextFire(a, cursor);
      if (!date || date.getTime() >= horizon) break;
      ids.push(await n.scheduleNotificationAsync({ content: content(n, a, false, silent), trigger: { type: T.DATE, date, channelId } }));
      if (a.repeat === 'once') break;
      cursor = new Date(date.getTime() + 1000);
    }
    return ids;
  }
  if (a.repeat === 'once') { const date = nextFire(a); return date ? [await n.scheduleNotificationAsync({ content: content(n, a, false, silent), trigger: { type: T.DATE, date, channelId } })] : []; }
  if (a.repeat === 'daily') return [await n.scheduleNotificationAsync({ content: content(n, a, false, silent), trigger: { type: T.DAILY, hour, minute, channelId } })];
  const ids: string[] = [];
  for (const d of a.weekdays) ids.push(await n.scheduleNotificationAsync({ content: content(n, a, false, silent), trigger: { type: T.WEEKLY, weekday: d + 1, hour, minute, channelId } }));
  return ids;
}
/** Re-registers every enabled alarm with the OS so they ring (sound + vibration) even when Azam is closed. */
export async function syncAlarmNotifications(userId: string, alarms: Alarm[], options: { silent?: boolean; expiresAt?: number | null } = {}): Promise<'web' | 'no-permission' | 'ok'> {
  if (Platform.OS === 'web') return 'web';
  const n = await import('expo-notifications');
  const silent = options.silent === true;
  const key = mapKey(userId);
  const permission = await n.getPermissionsAsync();
  const previous = ((await storage.getItem<any>(key, null)) as Record<string, string[]> | null) || {};
  const legacy = ((await storage.getItem<any>(LEGACY_MAP_KEY, null)) as Record<string, string[]> | null) || {};
  for (const ids of [...Object.values(previous), ...Object.values(legacy)]) for (const id of ids) await n.cancelScheduledNotificationAsync(id).catch(() => {});
  await storage.removeItem(LEGACY_MAP_KEY).catch(() => {});
  if (!permission.granted) {
    await storage.setItem(key, {} as any);
    return 'no-permission';
  }
  await prepare(n, silent);
  const next: Record<string, string[]> = {};
  for (const alarm of alarms.filter(a => a.enabled)) { const ids = await scheduleOne(n, alarm, silent, options.expiresAt); if (ids.length) next[alarm.id] = ids; }
  await storage.setItem(key, next as any);
  return 'ok';
}
export async function scheduleSnooze(userId: string, a: Alarm, expiresAt?: number | null) {
  if (Platform.OS === 'web') return false;
  if (expiresAt !== undefined && (!expiresAt || Date.now() + a.snooze_minutes * 60000 >= expiresAt)) return false;
  const { isNativeBlockerModuleAvailable, scheduleNativeDzikirSnooze } = await import('./blocker');
  if (isNativeBlockerModuleAvailable()) {
    await scheduleNativeDzikirSnooze(a.id, a.label, a.phrase, a.custom_audio_uri || '', a.snooze_minutes * 60);
    return true;
  }
  const n = await import('expo-notifications');
  if (!(await n.getPermissionsAsync()).granted) return false;
  await prepare(n);
  const id = await n.scheduleNotificationAsync({ content: content(n, a, true), trigger: { type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: a.snooze_minutes * 60, repeats: false, channelId: CHANNEL } });
  const key = snoozeKey(userId); const current = ((await storage.getItem<any>(key, null)) as string[] | null) || [];
  await storage.setItem(key, [...current, id] as any);
  return true;
}
export async function dismissPresentedAlarm(notificationId?: string) {
  if (Platform.OS === 'web') return;
  const n = await import('expo-notifications');
  if (notificationId) { await n.dismissNotificationAsync(notificationId).catch(() => {}); return; }
  const shown = await n.getPresentedNotificationsAsync();
  for (const item of shown) if (item.request.content.data?.type === 'alarm') await n.dismissNotificationAsync(item.request.identifier).catch(() => {});
}
export const dismissAlarmNotifications = dismissPresentedAlarm;
export async function cancelAlarmNotifications(userId: string) {
  if (Platform.OS === 'web') return;
  const n = await import('expo-notifications');
  const keys = [mapKey(userId), snoozeKey(userId), LEGACY_MAP_KEY];
  for (const key of keys) {
    const value = await storage.getItem<any>(key, null);
    const ids = Array.isArray(value) ? value : Object.values((value || {}) as Record<string, string[]>).flat();
    for (const id of ids) await n.cancelScheduledNotificationAsync(id).catch(() => {});
    await storage.removeItem(key).catch(() => {});
  }
  await dismissPresentedAlarm();
}
/** Android only: hands the alarm to the phone's Clock app so it also rings through the system alarm. */
export async function openSystemAlarm(a: Pick<Alarm, 'time' | 'label'>) {
  if (Platform.OS !== 'android') return false;
  const IntentLauncher = await import('expo-intent-launcher');
  const [hour, minute] = a.time.split(':').map(Number);
  await IntentLauncher.startActivityAsync('android.intent.action.SET_ALARM', { extra: { 'android.intent.extra.alarm.HOUR': hour, 'android.intent.extra.alarm.MINUTES': minute, 'android.intent.extra.alarm.MESSAGE': a.label, 'android.intent.extra.alarm.SKIP_UI': false, 'android.intent.extra.alarm.VIBRATE': true } });
  return true;
}
