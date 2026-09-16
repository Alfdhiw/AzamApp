import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, cacheOfflineResponse, dayInZone, onUnauthorized, setOfflineUser, setToken, TOKEN_KEY } from './api';
import { signInWithGoogle, signOutGoogle } from './auth/firebase';
import { applyLocalCheckin, applyPendingCheckins, cacheProgress, enqueueCheckin, loadCachedProgress, readPendingCheckins, syncPendingCheckins, type PrayerName } from './checkin-offline';
import { enqueueOfflineMutation, syncOfflineMutations } from './offline-mutations';
import { storage } from './utils/storage';
import { setColorScheme } from './theme';
import { setLanguage } from './i18n';

export type ScreenName = 'home' | 'quran' | 'focus' | 'progress' | 'settings' | 'qibla' | 'achievements' | 'pro' | 'reader' | 'hajj' | 'alarms' | 'sunnah';
export const INTRO_KEY = 'azam-intro-done';
export const INTRO_PREFS_KEY = 'azam-intro-prefs';
export const USER_CACHE_KEY = 'azam-user-cache';
const Context = createContext<any>(null);
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [introDone, setIntroDone] = useState<boolean | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [authError, setAuthError] = useState('');
  const [settings, setSettings] = useState<any>(null);
  const settingsRef = useRef<any>(null);
  const [screen, setScreen] = useState<ScreenName>('home');
  const [surah, setSurah] = useState(1);
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState<any>(null);
  const [now, setNow] = useState(new Date());
  const queryClient = useQueryClient();
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snoozeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastBlocker = useRef('');
  const notify = useCallback((text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text); toastTimer.current = setTimeout(() => setToast(''), 4200);
  }, []);
  const syncOffline = useCallback(async (userId: string) => {
    const [checkins, mutations] = await Promise.all([syncPendingCheckins(userId), syncOfflineMutations(userId)]);
    if (checkins.synced) await queryClient.invalidateQueries({ queryKey: ['progress', userId] });
    if (mutations.synced) {
      await queryClient.invalidateQueries({ queryKey: ['alarms', userId] });
      await queryClient.invalidateQueries({ queryKey: ['sunnah-status', userId] });
    }
    return { checkins, mutations };
  }, [queryClient]);
  const persistSettings = useCallback(async (userId: string, value: any) => {
    settingsRef.current = value;
    setSettings(value);
    setColorScheme(value.dark ? 'dark' : 'light');
    setLanguage(value.language);
    await cacheOfflineResponse('/settings', value);
    await enqueueOfflineMutation(userId, { type: 'settings', key: 'settings', method: 'PUT', path: '/settings', body: value });
    // The local state is authoritative until the network becomes available.
    void syncOffline(userId).catch(() => {});
    return value;
  }, [syncOffline]);
  const loadSettings = useCallback(async (userId?: string) => {
    if (userId) setOfflineUser(userId);
    const value = await api('/settings', undefined, 'GET', 5000); settingsRef.current = value; setSettings(value);
    setColorScheme(value.dark ? 'dark' : 'light'); setLanguage(value.language);
  }, []);
  const accept = useCallback(async (result: any) => {
    setToken(result.session_token);
    setOfflineUser(result.user?.user_id);
    await storage.secureSet(TOKEN_KEY, result.session_token);
    await storage.setItem(USER_CACHE_KEY, result.user as any);
    await loadSettings(result.user?.user_id);
    // Apply preferences captured during the pre-login guide (gender, reminder, location).
    const prefs = await storage.getItem<any>(INTRO_PREFS_KEY, null);
    const seenIntro = !!(await storage.getItem(INTRO_KEY, false));
    if ((prefs || seenIntro) && !settingsRef.current?.onboarded && result.user?.user_id) {
      await persistSettings(result.user.user_id, { ...settingsRef.current, ...(prefs || {}), onboarded: true });
    }
    setUser(result.user); setScreen('home');
  }, [loadSettings, persistSettings]);
  const finishIntro = useCallback(async (prefs: any) => {
    await storage.setItem(INTRO_PREFS_KEY, prefs); await storage.setItem(INTRO_KEY, true);
    setIntroDone(true); setShowIntro(false);
    if (settingsRef.current && user?.user_id) {
      await persistSettings(user.user_id, { ...settingsRef.current, ...prefs, onboarded: true });
    }
  }, [persistSettings, user]);
  useEffect(() => {
    onUnauthorized(() => {
      setOfflineUser(null); void storage.removeItem(USER_CACHE_KEY);
      setUser(null); setSettings(null); settingsRef.current = null; queryClient.clear();
    });
    (async () => {
      setIntroDone(!!(await storage.getItem(INTRO_KEY, false)));
      try {
        const stored = await storage.secureGet(TOKEN_KEY, '');
        if (stored) {
          setToken(stored);
          const cachedUser = await storage.getItem<any>(USER_CACHE_KEY, null);
          if (cachedUser?.user_id) setOfflineUser(cachedUser.user_id);
          try {
            const me = await api('/auth/me', undefined, 'GET', 5000);
            setOfflineUser(me.user_id);
            await storage.setItem(USER_CACHE_KEY, me as any);
            await loadSettings(me.user_id);
            setUser(me);
          } catch (error: any) {
            const status = Number(error?.status || 0);
            if (!cachedUser?.user_id || (status && status < 500)) throw error;
            // The token is still available locally; use the last known account
            // and settings when the API cannot be reached.
            setOfflineUser(cachedUser.user_id);
            await loadSettings(cachedUser.user_id);
            setUser(cachedUser);
          }
        }
      } catch (e: any) { setAuthError(e.message); } finally { setLoading(false); }
    })();
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => { clearInterval(timer); if (toastTimer.current) clearTimeout(toastTimer.current); if (snoozeTimer.current) clearTimeout(snoozeTimer.current); };
  }, [loadSettings, queryClient]);
  const guest = async () => {
    setLoading(true); setAuthError('');
    try { await accept(await api('/auth/guest', {})); } catch (e: any) { setAuthError(e.message); } finally { setLoading(false); }
  };
  const google = async () => {
    setLoading(true); setAuthError('');
    try {
      const result = await signInWithGoogle();
      await accept(await api('/auth/firebase', { id_token: result.idToken }));
    } catch (e: any) { setAuthError(e.message); } finally {
      // Firebase is only the identity proof; Azam's own session is persisted locally.
      try { await signOutGoogle(); } catch { /* Local session remains authoritative. */ }
      setLoading(false);
    }
  };
  const linkGoogle = async () => {
    setLoading(true); setAuthError('');
    try {
      const result = await signInWithGoogle();
      await accept(await api('/auth/firebase/link', { id_token: result.idToken }));
      return true;
    } catch (e: any) { setAuthError(e.message); return false; } finally {
      try { await signOutGoogle(); } catch { /* Local session remains authoritative. */ }
      setLoading(false);
    }
  };
  const updateSettings = async (patch: any) => {
    try {
      if (!user?.user_id || !settingsRef.current) throw new Error('Sesi pengguna belum tersedia.');
      await persistSettings(user.user_id, { ...settingsRef.current, ...patch });
      return true;
    } catch (e: any) { notify(e.message); return false; }
  };
  const logout = async () => {
    if (snoozeTimer.current) clearTimeout(snoozeTimer.current);
    try { await api('/auth/logout', {}); } catch { /* Local cleanup always runs. */ }
    try { await signOutGoogle(); } catch { /* Local cleanup always runs. */ }
    await storage.secureRemove(TOKEN_KEY); await storage.removeItem(USER_CACHE_KEY); setOfflineUser(null);
    setToken(''); setUser(null); setSettings(null); settingsRef.current = null;
    setModal(null); setScreen('home'); setColorScheme('light'); setLanguage('id'); queryClient.clear();
  };
  const day = dayInZone(settings?.timezone, now);
  const [month, setMonth] = useState(day.slice(0, 7));
  const progress = useQuery({
    queryKey: ['progress', user?.user_id, month, day],
    queryFn: async () => {
      let value: any;
      try {
        value = (await api(`/progress?month=${month}`, undefined, 'GET', 5000)).data;
      } catch (error) {
        // A previously fetched snapshot lets the home screen keep showing today's
        // local state while the server is unavailable.
        value = await loadCachedProgress(user.user_id, month);
        if (!value) throw error;
      }
      const pending = await readPendingCheckins(user.user_id);
      const withPending = applyPendingCheckins(value, pending, day) || value;
      await cacheProgress(user.user_id, month, withPending);
      return withPending;
    },
    enabled: !!user,
  });
  const prayers = useQuery({ queryKey: ['prayers', settings?.latitude, settings?.longitude, day], queryFn: () => api(`/prayers?latitude=${settings.latitude}&longitude=${settings.longitude}&day=${day}`, undefined, 'GET', 5000).then(r => r.data), enabled: !!settings });
  useEffect(() => {
    if (!user?.user_id) return;
    let disposed = false;
    const run = () => { if (!disposed) void syncOffline(user.user_id).catch(() => {}); };
    run();
    const interval = setInterval(run, 15000);
    const appStateSubscription = AppState.addEventListener('change', state => { if (state === 'active') run(); });
    let removeOnlineListener = () => {};
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('online', run);
      removeOnlineListener = () => window.removeEventListener('online', run);
    }
    return () => {
      disposed = true;
      clearInterval(interval);
      appStateSubscription.remove();
      removeOnlineListener();
    };
  }, [user?.user_id, syncOffline]);
  const localMinute = new Intl.DateTimeFormat('en-GB', { timeZone: settings?.timezone || 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  const nextDate = new Date(`${day}T12:00:00Z`); nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const tomorrow = nextDate.toISOString().slice(0, 10);
  const afterLastPrayer = !!prayers.data?.prayers?.length && !prayers.data.prayers.some((p: any) => p.time > localMinute);
  const tomorrowPrayers = useQuery({ queryKey: ['prayers', settings?.latitude, settings?.longitude, tomorrow], queryFn: () => api(`/prayers?latitude=${settings.latitude}&longitude=${settings.longitude}&day=${tomorrow}`, undefined, 'GET', 5000).then(r => r.data), enabled: !!settings && afterLastPrayer });
  // Prime the API cache with a rolling seven-day window. Each day has its own
  // cache key, so an offline app can still move through the upcoming schedule.
  const prayerLatitude = settings?.latitude;
  const prayerLongitude = settings?.longitude;
  useEffect(() => {
    if (prayerLatitude === undefined || prayerLongitude === undefined) return;
    let disposed = false;
    const loadSchedule = async () => {
      const dates = Array.from({ length: 7 }, (_, offset) => {
        const date = new Date(`${day}T12:00:00Z`);
        date.setUTCDate(date.getUTCDate() + offset);
        return date.toISOString().slice(0, 10);
      });
      await Promise.all(dates.map(date => disposed ? Promise.resolve() : api(`/prayers?latitude=${prayerLatitude}&longitude=${prayerLongitude}&day=${date}`, undefined, 'GET', 5000).catch(() => null)));
    };
    void loadSchedule();
    return () => { disposed = true; };
  }, [day, prayerLatitude, prayerLongitude]);
  useEffect(() => {
    if (!user || !settings?.onboarded || !settings?.blocker_enabled || !settings.blocked_apps.length) return;
    const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const nowMin = toMin(localMinute); const lead = settings.reminder_minutes ?? 10;
    const prayer = prayers.data?.prayers.find((p: any) => { const diff = toMin(p.time) - nowMin; return diff >= 0 && diff <= lead && settings.blocked_prayers.includes(p.name); });
    const key = prayer ? `${user.user_id}:${day}:${prayer.name}` : '';
    if (key && lastBlocker.current !== key) {
      lastBlocker.current = key;
      (async () => {
        const shown = await storage.getItem('last-blocker-demo', '');
        if (shown !== key) { await storage.setItem('last-blocker-demo', key); setModal({ type: 'blocker', prayer: prayer.name, pro: settings.pro_preview }); }
      })();
    }
  }, [user, settings, prayers.data, day, localMinute]);
  const events = useQuery({ queryKey: ['islamic-events', day], queryFn: () => api(`/islamic-events?start=${day}&days=400`).then(r => r.data), enabled: !!user, staleTime: 86400000 });
  const daily = useQuery({ queryKey: ['daily', day], queryFn: () => api(`/quran/daily?day=${day}`).then(r => r.data), enabled: !!user, staleTime: 3600000 });
  // Alarms live on the server (synced across devices) with a local copy so they still load and ring offline.
  const alarms = useQuery({ queryKey: ['alarms', user?.user_id], enabled: !!user, queryFn: async () => {
    const key = `alarms-cache:${user.user_id}`;
    try { const list = (await api('/alarms')).data; await storage.setItem(key, list as any); return list; }
    catch (e) { const cached = (await storage.getItem<any>(key, null)) as any[] | null; if (cached) return cached; throw e; }
  } });
  const alarmPayload = (input: any) => ({
    label: input.label,
    time: input.time,
    repeat: input.repeat,
    date: input.date ?? null,
    weekdays: Array.isArray(input.weekdays) ? input.weekdays : [],
    enabled: !!input.enabled,
    phrase: input.phrase,
    snooze_minutes: input.snooze_minutes,
  });
  const saveAlarm = async (input: any, id?: string) => {
    if (!user?.user_id) throw new Error('Sesi pengguna belum tersedia.');
    const current = (Array.isArray(alarms.data) ? alarms.data : []) as any[];
    const localId = id || `alarm_offline_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const existing = current.find(alarm => alarm.id === localId);
    const payload = alarmPayload(input);
    const value = {
      ...payload,
      id: localId,
      created_at: existing?.created_at || input.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const next = existing ? current.map(alarm => alarm.id === localId ? value : alarm) : [...current, value];
    queryClient.setQueryData(['alarms', user.user_id], next);
    await storage.setItem(`alarms-cache:${user.user_id}`, next as any);
    const offlineCreated = localId.startsWith('alarm_offline_');
    const method = !id || offlineCreated ? 'POST' : 'PUT';
    await enqueueOfflineMutation(user.user_id, {
      type: 'alarm', key: localId, method,
      path: method === 'POST' ? '/alarms' : `/alarms/${localId}`,
      body: method === 'POST' ? { ...payload, client_id: localId } : payload,
    });
    void syncOffline(user.user_id).catch(() => {});
    return value;
  };
  const removeAlarm = async (id: string) => {
    if (!user?.user_id) throw new Error('Sesi pengguna belum tersedia.');
    const current = (Array.isArray(alarms.data) ? alarms.data : []) as any[];
    const next = current.filter(alarm => alarm.id !== id);
    queryClient.setQueryData(['alarms', user.user_id], next);
    await storage.setItem(`alarms-cache:${user.user_id}`, next as any);
    await enqueueOfflineMutation(user.user_id, { type: 'alarm', key: id, method: 'DELETE', path: `/alarms/${id}` });
    void syncOffline(user.user_id).catch(() => {});
  };
  // Celebrate newly unlocked levels once, per account.
  useEffect(() => {
    const levels = progress.data?.levels; if (!user || !levels) return;
    const key = `levels-seen:${user.user_id}`; const unlocked = levels.filter((l: any) => l.unlocked).map((l: any) => l.name);
    (async () => {
      const seen = (await storage.getItem<any>(key, null)) as string[] | null;
      if (seen === null) { await storage.setItem(key, unlocked); return; }
      const fresh = unlocked.filter((name: string) => !seen.includes(name));
      if (fresh.length) { await storage.setItem(key, unlocked); setModal({ type: 'levelup', level: fresh[fresh.length - 1] }); }
    })();
  }, [user, progress.data]);
  // Push registration + smart sunnah nudge — runs once per app open when signed in.
  useEffect(() => {
    if (!user || !settings?.onboarded || Platform.OS === 'web') return;
    (async () => {
      try {
        const Notifications = await import('expo-notifications');
        if ((await Notifications.getPermissionsAsync()).granted) {
          const tokenResp = await Notifications.getDevicePushTokenAsync();
          await api('/register-push', { user_id: user.user_id, platform: Platform.OS, device_token: String(tokenResp.data) }, 'POST');
        }
      } catch { /* push registration is non-blocking */ }
      try { await api('/sunnah/nudge-check', {}, 'POST'); } catch { /* nudge is non-blocking */ }
    })();
  }, [user, settings?.onboarded]);
  const [checking, setChecking] = useState(false);
  const checkin = async (name: string, date = day) => {
    if (checking) return;
    setChecking(true);
    const completed = !(date === day ? progress.data?.today : progress.data?.calendar?.[date])?.includes(name);
    try {
      if (!user?.user_id) throw new Error('Sesi pengguna belum tersedia.');
      await enqueueCheckin(user.user_id, { date, prayer: name as PrayerName, completed });
      const nextProgress = applyLocalCheckin(progress.data, date, name as PrayerName, completed, day);
      queryClient.setQueryData(['progress', user.user_id, month, day], nextProgress);
      await cacheProgress(user.user_id, month, nextProgress);
      // Do not await the network here: tapping remains instant while offline.
      void syncOffline(user.user_id).catch(() => {});
      if (completed) setModal({ type: 'success', prayer: name });
      else notify('Catatan salat dibatalkan.');
    } catch (e: any) { notify(e.message); } finally { setChecking(false); }
  };
  const [lastTab, setLastTab] = useState<ScreenName>('home');
  const go = (next: ScreenName) => { if (['home', 'qibla', 'focus', 'quran', 'progress'].includes(screen)) setLastTab(screen); setScreen(next); };
  const read = (number: number) => { setSurah(number); go('reader'); };
  const snooze = () => {
    if (snoozeTimer.current) clearTimeout(snoozeTimer.current);
    setModal(null);
    notify('Pengingat demonstrasi muncul dalam 5 menit selama sesi Azam tetap terbuka.');
    snoozeTimer.current = setTimeout(() => setModal({ type: 'blocker' }), 5 * 60 * 1000);
  };
  return <Context.Provider value={{ user, setUser, loading, authError, guest, google, linkGoogle, logout, settings, updateSettings, syncOffline, screen, go, lastTab, surah, read, introDone, showIntro, setShowIntro, finishIntro,
    toast, notify, modal, setModal, now, day, localMinute, month, setMonth, events, progress, prayers, tomorrowPrayers, daily, checkin, checking, snooze, alarms, saveAlarm, removeAlarm }}>{children}</Context.Provider>;
}
export const useApp = () => useContext(Context);
