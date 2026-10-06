import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { blocker, isNativeBlockerModuleAvailable, type BlockerConfig, type BlockerScheduleEntry, type NativeDzikirAlarm } from '../modules/azam-blocker/src';
import { BLOCKED_PACKAGE_MAP, normalizeInstalledBlockerApps, type InstalledBlockerApp } from './blocker-apps';
export { BLOCKED_PACKAGE_MAP } from './blocker-apps';

export const isNativeBlocker = Platform.OS === 'android';
export const isSystemBlockerIncluded = Constants.expoConfig?.extra?.systemBlockerIncluded !== false;
export const BLOCKER_SCHEDULE_DAYS = 14;

export function packageCandidates(label: string) {
  return BLOCKED_PACKAGE_MAP[label] || [];
}

export async function loadInstalledApps(): Promise<InstalledBlockerApp[] | null> {
  if (!isNativeBlocker) return null;
  try {
    // Keep the lookup in one place so the settings list and the add-app sheet
    // use the same Android package visibility behavior.
    const kit = require('react-native-launcher-kit') as any; // eslint-disable-line @typescript-eslint/no-require-imports
    const apps = await kit.InstalledApps.getSortedApps({ includeVersion: false, includeAccentColor: false });
    return normalizeInstalledBlockerApps(apps, Constants.expoConfig?.android?.package || 'com.emergent.qurandaily.fst79v');
  } catch {
    return null;
  }
}

export async function loadInstalledPackages(): Promise<Set<string> | null> {
  const apps = await loadInstalledApps();
  return apps ? new Set(apps.map(app => app.packageName)) : null;
}

export function checkinId(date: string, prayer: string) {
  return `${date}:${prayer}`;
}

export async function consumeNativeCheckinToken(date: string, prayer: string, token: string) {
  if (!isNativeBlockerModuleAvailable()) return false;
  return blocker.consumeCheckinToken(checkinId(date, prayer), token);
}

export function blockedPackagesForSettings(settings: any): string[] {
  const names = Array.isArray(settings?.blocked_apps) ? settings.blocked_apps : [];
  const known = names.flatMap((name: string) => packageCandidates(name));
  const custom = (Array.isArray(settings?.custom_apps) ? settings.custom_apps : [])
    .filter((app: any) => names.includes(app.name) && typeof app.package === 'string')
    .map((app: any) => app.package);
  const stored = Array.isArray(settings?.blocked_packages) ? settings.blocked_packages : [];
  return [...new Set([...stored, ...known, ...custom].map(value => String(value).trim()).filter(Boolean))].slice(0, 30);
}

export function scheduleEntries(date: string, payload: any): BlockerScheduleEntry[] {
  const prayers = Array.isArray(payload?.prayers) ? payload.prayers : [];
  return prayers.flatMap((prayer: any) => {
    const name = typeof prayer?.name === 'string' ? prayer.name : '';
    const time = typeof prayer?.time === 'string' ? prayer.time.slice(0, 5) : '';
    return name && /^\d{2}:\d{2}$/.test(time) ? [{ id: checkinId(date, name), date, prayer: name, time }] : [];
  });
}

function zonedNow(now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now);
  const value = (type: string) => parts.find(part => part.type === type)?.value || '';
  return {
    date: `${value('year')}-${value('month')}-${value('day')}`,
    time: `${value('hour')}:${value('minute')}`,
  };
}

export function blockerReadiness(settings: any, schedule: BlockerScheduleEntry[]) {
  const blockedPackages = blockedPackagesForSettings(settings);
  const blockedPrayers = Array.isArray(settings?.blocked_prayers) ? settings.blocked_prayers : [];
  const selectedSchedule = schedule.filter(entry => blockedPrayers.includes(entry.prayer));
  return {
    ready: blockedPackages.length > 0 && blockedPrayers.length > 0 && selectedSchedule.length > 0,
    blockedPackageCount: blockedPackages.length,
    blockedPrayerCount: blockedPrayers.length,
    scheduleCount: selectedSchedule.length,
  };
}

export function nextBlockerEntry(
  settings: any,
  schedule: BlockerScheduleEntry[],
  now = new Date(),
  completedCheckins: string[] = [],
) {
  const timezone = settings?.timezone || 'Asia/Jakarta';
  const current = zonedNow(now, timezone);
  const blockedPrayers = Array.isArray(settings?.blocked_prayers) ? settings.blocked_prayers : [];
  const completed = new Set(completedCheckins);
  return schedule
    .filter(entry => blockedPrayers.includes(entry.prayer) && !completed.has(entry.id))
    .filter(entry => entry.date > current.date || (entry.date === current.date && entry.time >= current.time))
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))[0] || null;
}

export function backendUrl() {
  return String(Constants.expoConfig?.extra?.backendUrl || process.env.EXPO_PUBLIC_BACKEND_URL || '').replace(/\/$/, '');
}

export async function configureNativeBlocker(settings: any, schedule: BlockerScheduleEntry[], completedCheckins: string[]) {
  if (!isNativeBlocker) return;
  const includeSystemBlocker = isSystemBlockerIncluded;
  const readiness = blockerReadiness(settings, schedule);
  const config: BlockerConfig = {
    // Never leave the native service enabled with incomplete inputs. This is
    // also enforced in the Kotlin store so a stale JS state cannot activate it.
    enabled: includeSystemBlocker && !!settings?.blocker_enabled && readiness.ready,
    adhanSound: includeSystemBlocker && settings?.adhan_sound !== false,
    backendUrl: backendUrl(),
    timezone: settings?.timezone || 'Asia/Jakarta',
    latitude: Number(settings?.latitude),
    longitude: Number(settings?.longitude),
    blockedPackages: includeSystemBlocker ? blockedPackagesForSettings(settings) : [],
    blockedPrayers: includeSystemBlocker && Array.isArray(settings?.blocked_prayers) ? settings.blocked_prayers : [],
    reminderMinutes: Number(settings?.reminder_minutes ?? 10),
    schedule,
    completedCheckins,
  };
  await blocker.configure(config);
}

export async function configureNativeDzikirAlarms(alarms: NativeDzikirAlarm[], proExpiresAt: number | null = null, userId = '', proProof = '') {
  if (!isNativeBlockerModuleAvailable()) return false;
  return blocker.configureDzikirAlarms(alarms, proExpiresAt, userId, proProof);
}

export async function scheduleNativeDzikirSnooze(alarmId: string, label: string, phrase: string, audioUri: string, seconds: number) {
  if (!isNativeBlockerModuleAvailable()) return false;
  return blocker.scheduleDzikirSnooze(alarmId, label, phrase, audioUri, seconds);
}

export async function stopNativeDzikirAlarm() {
  if (!isNativeBlockerModuleAvailable()) return false;
  return blocker.stopDzikirAlarm();
}

export async function getNativeAlarmTimingStatus() {
  if (!isNativeBlockerModuleAvailable()) return { supported: false, exactGranted: false, usingExact: false };
  return blocker.getAlarmTimingStatus();
}

export async function openNativeExactAlarmSettings() {
  if (!isNativeBlockerModuleAvailable()) return false;
  await blocker.openExactAlarmSettings();
  return true;
}

export { blocker, isNativeBlockerModuleAvailable };
