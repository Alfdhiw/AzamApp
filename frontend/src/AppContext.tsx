import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, cacheOfflineResponse, dayInZone, onUnauthorized, setOfflineUser, setToken, TOKEN_KEY } from './api';
import { signInWithGoogle, signOutGoogle } from './auth/firebase';
import { applyLocalCheckin, applyPendingCheckins, cacheProgress, cacheProgressSummary, enqueueCheckin, loadCachedProgress, loadCachedProgressSummary, readPendingCheckins, syncPendingCheckins, type PendingCheckin, type PrayerName } from './checkin-offline';
import { enqueueOfflineMutation, syncOfflineMutations } from './offline-mutations';
import { storage } from './utils/storage';
import { setColorScheme } from './theme';
import { setLanguage } from './i18n';
import { getNotificationPermission, type NotificationPermissionStatus } from './permissions';
import { BLOCKER_SCHEDULE_DAYS, blocker as nativeBlocker, checkinId, configureNativeBlocker, isNativeBlocker, scheduleEntries } from './blocker';
import { hasPro } from './pro';
import { clearProAccess, useProAccess } from './pro-access';
import { clearPendingPurchases, useBilling } from './billing';
import { cancelAlarmNotifications, deviceTimezone } from './alarms';
import { cancelSunnahNotifications } from './sunnah-notifications';
import { getCustomAlarmAudioForAlarm, removeCustomAlarmAudio } from './custom-alarm-audio';
import { PRAYER_TUTORIAL_MODAL } from './prayer-checkin-tutorial';

export type ScreenName = 'home' | 'quran' | 'focus' | 'progress' | 'settings' | 'qibla' | 'achievements' | 'pro' | 'reader' | 'hajj' | 'alarms' | 'sunnah';
export const MAIN_SCREENS: ScreenName[] = ['home', 'qibla', 'focus', 'quran', 'progress'];
export const INTRO_KEY = 'azam-intro-done';
export const INTRO_PREFS_KEY = 'azam-intro-prefs';
export const USER_CACHE_KEY = 'azam-user-cache';
const Context = createContext<any>(null);
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const proAccess = useProAccess(user);
  const billing = useBilling(user, proAccess.accept);
  const [loading, setLoading] = useState(true);
  const [introDone, setIntroDone] = useState<boolean | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [authError, setAuthError] = useState('');
  const [settings, setSettings] = useState<any>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermissionStatus>('undetermined');
  const settingsRef = useRef<any>(null);
  const [screen, setScreen] = useState<ScreenName>('home');
  const [routeStack, setRouteStack] = useState<ScreenName[]>([]);
  const [surah, setSurah] = useState(1);
  const [readerVerse, setReaderVerse] = useState<number | null>(null);
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState<any>(null);
  const [checkinTutorialRequest, setCheckinTutorialRequest] = useState<{ userId: string } | null>(null);
  const [now, setNow] = useState(new Date());
  const queryClient = useQueryClient();
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snoozeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readingProgressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastBlocker = useRef('');
  const [blockerSchedule, setBlockerSchedule] = useState<any[]>([]);
  const [blockerScheduleLoading, setBlockerScheduleLoading] = useState(false);
  const [blockerScheduleLoaded, setBlockerScheduleLoaded] = useState(false);
  const [pendingCheckins, setPendingCheckins] = useState<PendingCheckin[]>([]);
  const [checkinSyncState, setCheckinSyncState] = useState<'idle' | 'syncing' | 'pending' | 'error'>('idle');
  const notify = useCallback((text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text); toastTimer.current = setTimeout(() => setToast(''), 4200);
  }, []);
  const refreshNotificationPermission = useCallback(async () => {
    const status = await getNotificationPermission();
    setNotificationPermission(status);
    return status;
  }, []);
  const syncOffline = useCallback(async (userId: string) => {
    const queued = await readPendingCheckins(userId);
    if (queued.length) setCheckinSyncState('syncing');
    try {
      const [checkins, mutations] = await Promise.all([syncPendingCheckins(userId), syncOfflineMutations(userId)]);
      const remaining = await readPendingCheckins(userId);
      setPendingCheckins(remaining);
      setCheckinSyncState(checkins.error ? 'error' : remaining.length ? 'pending' : 'idle');
      if (checkins.synced) await queryClient.invalidateQueries({ queryKey: ['progress', userId] });
      if (mutations.synced) {
        await queryClient.invalidateQueries({ queryKey: ['alarms', userId] });
        await queryClient.invalidateQueries({ queryKey: ['sunnah-status', userId] });
      }
      return { checkins, mutations };
    } catch (error) {
      const remaining = await readPendingCheckins(userId);
      setPendingCheckins(remaining);
      setCheckinSyncState(remaining.length ? 'error' : 'idle');
      throw error;
    }
  }, [queryClient]);
  const persistSettings = useCallback(async (userId: string, value: any) => {
    settingsRef.current = value;
    setSettings(value);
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
    setLanguage(value.language);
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
    setCheckinTutorialRequest(null);
    setModal((current: any) => current?.type === PRAYER_TUTORIAL_MODAL ? null : current);
    setUser(result.user); setRouteStack([]); setScreen('home');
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
      void nativeBlocker.clearConfig().catch(() => {});
      void storage.getItem<any>(USER_CACHE_KEY, null).then(async cached => {
        if (cached?.user_id) {
          await clearProAccess(cached.user_id); await clearPendingPurchases(cached.user_id);
          await cancelAlarmNotifications(cached.user_id).catch(() => {});
          await cancelSunnahNotifications(cached.user_id).catch(() => {});
        }
      });
      setOfflineUser(null); void storage.removeItem(USER_CACHE_KEY);
      setCheckinTutorialRequest(null);
      setModal((current: any) => current?.type === PRAYER_TUTORIAL_MODAL ? null : current);
      setUser(null); setSettings(null); setNotificationPermission('undetermined'); setBlockerSchedule([]); setPendingCheckins([]); setCheckinSyncState('idle'); settingsRef.current = null; queryClient.clear();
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
    return () => { clearInterval(timer); if (toastTimer.current) clearTimeout(toastTimer.current); if (snoozeTimer.current) clearTimeout(snoozeTimer.current); if (readingProgressTimer.current) clearTimeout(readingProgressTimer.current); };
  }, [loadSettings, queryClient]);
  useEffect(() => {
    // Preserve the preference, but a lapsed entitlement must not keep Pro active.
    setColorScheme(settings?.dark && hasPro({ pro_entitlement: proAccess.entitlement }) ? 'dark' : 'light');
  }, [settings?.dark, proAccess.entitlement]);
  useEffect(() => {
    if (!user?.user_id) return;
    const timer = setTimeout(() => { void refreshNotificationPermission(); }, 0);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void refreshNotificationPermission();
    });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [user?.user_id, refreshNotificationPermission]);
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
      // Subscription grants and legacy trial dates are never a settings mutation.
      const { pro_preview: _grant, pro_trial_started: _trial, pro_entitlement: _proof, ...safePatch } = patch;
      void _grant; void _trial; void _proof;
      await persistSettings(user.user_id, { ...settingsRef.current, ...safePatch });
      return true;
    } catch (e: any) { notify(e.message); return false; }
  };
  const updateReadingProgress = useCallback((nextSurah: number, nextVerse: number) => {
    if (!user?.user_id || !settingsRef.current) return;
    if (settingsRef.current.last_surah === nextSurah && settingsRef.current.last_verse === nextVerse) return;
    const next = { ...settingsRef.current, last_surah: nextSurah, last_verse: nextVerse };
    settingsRef.current = next;
    setSettings(next);
    void cacheOfflineResponse('/settings', next);
    if (readingProgressTimer.current) clearTimeout(readingProgressTimer.current);
    readingProgressTimer.current = setTimeout(() => {
      const latest = settingsRef.current || next;
      void enqueueOfflineMutation(user.user_id, { type: 'settings', key: 'settings', method: 'PUT', path: '/settings', body: latest })
        .then(() => syncOffline(user.user_id))
        .catch(() => {});
    }, 1000);
  }, [syncOffline, user]);
  const logout = async () => {
    const departingUser = user?.user_id;
    // Capture the authorized logout request before invalidating local ownership.
    const remoteLogout = api('/auth/logout', {}).catch(() => {});
    setToken(''); setUser(null); setSettings(null); settingsRef.current = null; setModal(null); setCheckinTutorialRequest(null);
    if (departingUser) { await clearProAccess(departingUser); await clearPendingPurchases(departingUser); }
    if (snoozeTimer.current) clearTimeout(snoozeTimer.current);
    if (departingUser) { try { await cancelAlarmNotifications(departingUser); } catch { /* Local cleanup continues even if notification APIs fail. */ } }
    if (departingUser) await cancelSunnahNotifications(departingUser).catch(() => {});
    await remoteLogout;
    try { await signOutGoogle(); } catch { /* Local cleanup always runs. */ }
    try { await nativeBlocker.clearConfig(); } catch { /* Native cleanup is best effort. */ }
    await storage.secureRemove(TOKEN_KEY); await storage.removeItem(USER_CACHE_KEY); setOfflineUser(null);
    setToken(''); setUser(null); setSettings(null); setNotificationPermission('undetermined'); setBlockerSchedule([]); setPendingCheckins([]); setCheckinSyncState('idle'); settingsRef.current = null;
    setModal(null); setRouteStack([]); setScreen('home'); setColorScheme('light'); setLanguage('id'); queryClient.clear();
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
      if (!Array.isArray(value.completed_dates)) {
        const summary = await loadCachedProgressSummary(user.user_id);
        if (summary) {
          value = {
            ...value,
            completed_dates: summary.completedDates,
            streak: summary.streak,
            best: summary.best,
            total: summary.total,
            complete_days: summary.completeDays,
            levels: summary.levels,
          };
        }
      }
      const pending = await readPendingCheckins(user.user_id);
      setPendingCheckins(pending);
      const withPending = applyPendingCheckins(value, pending, day) || value;
      await cacheProgress(user.user_id, month, withPending);
      await cacheProgressSummary(user.user_id, withPending);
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
  useEffect(() => {
    if (!user?.user_id) return;
    void readPendingCheckins(user.user_id).then(items => {
      setPendingCheckins(items);
      setCheckinSyncState(items.length ? 'pending' : 'idle');
    });
  }, [user?.user_id]);
  const localMinute = new Intl.DateTimeFormat('en-GB', { timeZone: settings?.timezone || 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  const nextDate = new Date(`${day}T12:00:00Z`); nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const tomorrow = nextDate.toISOString().slice(0, 10);
  const afterLastPrayer = !!prayers.data?.prayers?.length && !prayers.data.prayers.some((p: any) => p.time > localMinute);
  const tomorrowPrayers = useQuery({ queryKey: ['prayers', settings?.latitude, settings?.longitude, tomorrow], queryFn: () => api(`/prayers?latitude=${settings.latitude}&longitude=${settings.longitude}&day=${tomorrow}`, undefined, 'GET', 5000).then(r => r.data), enabled: !!settings && afterLastPrayer });
  // Prime the API cache with one bounded rolling seven-day window. The cache
  // key is stable per user so changing location cannot create a new permanent
  // cache entry on every refresh.
  const prayerLatitude = settings?.latitude;
  const prayerLongitude = settings?.longitude;
  useEffect(() => {
    let disposed = false;
    if (!user?.user_id || prayerLatitude === undefined || prayerLongitude === undefined) {
      void Promise.resolve().then(() => {
        if (disposed) return;
        setBlockerSchedule([]);
        setBlockerScheduleLoading(false);
        setBlockerScheduleLoaded(false);
      });
      return () => { disposed = true; };
    }
    const scheduleCacheKey = `blocker-schedule-cache:${user.user_id}`;
    const legacyScheduleCacheKey = `blocker-schedule-cache:${user.user_id}:${prayerLatitude}:${prayerLongitude}`;
    const loadSchedule = async () => {
      setBlockerScheduleLoading(true);
      setBlockerScheduleLoaded(false);
      const dates = Array.from({ length: BLOCKER_SCHEDULE_DAYS }, (_, offset) => {
        const date = new Date(`${day}T12:00:00Z`);
        date.setUTCDate(date.getUTCDate() + offset);
        return date.toISOString().slice(0, 10);
      });
      const results = await Promise.all(dates.map(async date => {
        if (disposed) return [];
        const response = await api(`/prayers?latitude=${prayerLatitude}&longitude=${prayerLongitude}&day=${date}`, undefined, 'GET', 5000).catch(() => null);
        return response ? scheduleEntries(date, response.data) : [];
      }));
      const incoming = results.flat();
      const cachedValue = await storage.getItem<any>(scheduleCacheKey, null);
      const cachedPayload = cachedValue && !Array.isArray(cachedValue) ? cachedValue : null;
      const cached = cachedPayload && cachedPayload.latitude === prayerLatitude && cachedPayload.longitude === prayerLongitude
        ? cachedPayload.entries
        : Array.isArray(cachedValue) ? cachedValue : await storage.getItem<any>(legacyScheduleCacheKey, []);
      const merged = [...(Array.isArray(cached) ? cached : []), ...incoming].reduce((map, entry) => map.set(entry.id, entry), new Map<string, any>());
      const dateSet = new Set(dates);
      const next = [...merged.values()].filter(entry => dateSet.has(entry?.date));
      if (!disposed) {
        setBlockerSchedule(next);
        void storage.setItem(scheduleCacheKey, { version: 1, latitude: prayerLatitude, longitude: prayerLongitude, entries: next } as any).catch(() => {});
        void storage.removeItem(legacyScheduleCacheKey).catch(() => {});
        setBlockerScheduleLoading(false);
        setBlockerScheduleLoaded(true);
      }
    };
    void loadSchedule().catch(() => {
      if (!disposed) {
        setBlockerScheduleLoading(false);
        setBlockerScheduleLoaded(true);
      }
    });
    return () => { disposed = true; };
  }, [day, prayerLatitude, prayerLongitude, user?.user_id]);
  useEffect(() => {
    if (!isNativeBlocker || !user || !settings) return;
    // Keep the persisted native scheduler running while the initial cache/API
    // load is still pending. An empty React state is not a request to disable it.
    if (settings.blocker_enabled && !blockerScheduleLoaded && blockerSchedule.length === 0) return;
    const calendar = progress.data?.calendar || {};
    const completedCheckins = Object.entries(calendar).flatMap(([date, names]) =>
      (Array.isArray(names) ? names : []).map(name => checkinId(date, String(name))),
    );
    if (day && Array.isArray(progress.data?.today)) {
      completedCheckins.push(...progress.data.today.map((name: string) => checkinId(day, name)));
    }
    void configureNativeBlocker(settings, blockerSchedule, completedCheckins).catch(() => {});
  }, [user, settings, day, progress.data?.calendar, progress.data?.today, blockerSchedule, blockerScheduleLoaded]);
  useEffect(() => {
    if (isNativeBlocker) return;
    if (!user || !settings?.onboarded || !settings?.blocker_enabled || !settings.blocked_apps.length) return;
    const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const nowMin = toMin(localMinute); const lead = settings.reminder_minutes ?? 10;
    const prayer = prayers.data?.prayers.find((p: any) => { const diff = toMin(p.time) - nowMin; return diff >= 0 && diff <= lead && settings.blocked_prayers.includes(p.name); });
    const key = prayer ? `${user.user_id}:${day}:${prayer.name}` : '';
    if (key && lastBlocker.current !== key) {
      lastBlocker.current = key;
      (async () => {
        const shown = await storage.getItem('last-blocker-demo', '');
        if (shown !== key) { await storage.setItem('last-blocker-demo', key); setModal({ type: 'blocker', prayer: prayer.name, pro: hasPro({ pro_entitlement: proAccess.entitlement }) }); }
      })();
    }
  }, [user, settings, prayers.data, day, localMinute, proAccess.entitlement]);
  const events = useQuery({ queryKey: ['islamic-events', day], queryFn: () => api(`/islamic-events?start=${day}&days=400`).then(r => r.data), enabled: !!user, staleTime: 86400000 });
  const daily = useQuery({ queryKey: ['daily', day], queryFn: () => api(`/quran/daily?day=${day}`).then(r => r.data), enabled: !!user, staleTime: 3600000 });
  // Alarms live on the server (synced across devices) with a local copy so they still load and ring offline.
  const enrichAlarmAudio = async (list: any[], serverSynced = false) => Promise.all(list.map(async alarm => {
    const audio = await getCustomAlarmAudioForAlarm(user.user_id, String(alarm.id)).catch(() => null);
    return { ...alarm, timezone: alarm.timezone || 'Asia/Jakarta', server_synced: serverSynced || alarm.server_synced === true, custom_audio_uri: audio?.uri || null };
  }));
  const alarms = useQuery({ queryKey: ['alarms', user?.user_id], enabled: !!user, queryFn: async () => {
    const key = `alarms-cache:${user.user_id}`;
    try { const list = await enrichAlarmAudio((await api('/alarms')).data as any[], true); await storage.setItem(key, list as any); return list; }
    catch (e) { const cached = (await storage.getItem<any>(key, null)) as any[] | null; if (cached) return enrichAlarmAudio(cached); throw e; }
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
    timezone: input.timezone || deviceTimezone(),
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
      custom_audio_uri: input.custom_audio_uri !== undefined ? input.custom_audio_uri : (existing?.custom_audio_uri || null),
      timezone: payload.timezone,
      server_synced: existing?.server_synced === true,
      created_at: existing?.created_at || input.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const next = existing ? current.map(alarm => alarm.id === localId ? value : alarm) : [...current, value];
    queryClient.setQueryData(['alarms', user.user_id], next);
    await storage.setItem(`alarms-cache:${user.user_id}`, next as any);
    // A local alarm keeps its client_id while it is queued. Only a server-acknowledged
    // record may use PUT; edits made before the first sync must remain one POST.
    const method = existing?.server_synced === true ? 'PUT' : 'POST';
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
    await removeCustomAlarmAudio(user.user_id, id);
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
  const checkin = async (name: string, date = day, options?: { completed?: boolean; showSuccess?: boolean; returnToTarget?: boolean }) => {
    if (checking) return false;
    setChecking(true);
    const alreadyCompleted = (date === day ? progress.data?.today : progress.data?.calendar?.[date])?.includes(name) ?? false;
    const completed = options?.completed ?? !alreadyCompleted;
    try {
      if (!user?.user_id) throw new Error('Sesi pengguna belum tersedia.');
      const basePrayers = (date === day ? progress.data?.today : progress.data?.calendar?.[date]) || [];
      await enqueueCheckin(user.user_id, { date, prayer: name as PrayerName, completed, basePrayers: basePrayers as PrayerName[] });
      const nextProgress = applyLocalCheckin(progress.data, date, name as PrayerName, completed, day, basePrayers as PrayerName[]);
      queryClient.setQueryData(['progress', user.user_id, month, day], nextProgress);
      await cacheProgress(user.user_id, month, nextProgress);
      await cacheProgressSummary(user.user_id, nextProgress);
      setPendingCheckins(await readPendingCheckins(user.user_id));
      setCheckinSyncState('pending');
      if (isNativeBlocker) await nativeBlocker.completeCheckin(checkinId(date, name), completed, options?.returnToTarget === true).catch(() => {});
      // Do not await the network here: tapping remains instant while offline.
      void syncOffline(user.user_id).catch(() => {});
      if (completed) { if (options?.showSuccess !== false) setModal({ type: 'success', prayer: name }); }
      else notify('Catatan salat dibatalkan.');
      return true;
    } catch (e: any) { notify(e.message); return false; } finally { setChecking(false); }
  };
  const go = useCallback((next: ScreenName) => {
    if (next === screen) return;
    if (MAIN_SCREENS.includes(next)) setRouteStack([]);
    else setRouteStack(stack => [...stack, screen]);
    setScreen(next);
  }, [screen]);
  const goBack = useCallback(() => {
    const target = routeStack[routeStack.length - 1] || 'home';
    setRouteStack(routeStack.slice(0, -1));
    setScreen(target);
  }, [routeStack]);
  const requestCheckinTutorial = useCallback(() => {
    if (!user?.user_id) return;
    setCheckinTutorialRequest({ userId: user.user_id });
    go('home');
  }, [go, user]);
  const read = (number: number, verse?: number) => { setSurah(number); setReaderVerse(verse ?? null); go('reader'); };
  const snooze = () => {
    if (snoozeTimer.current) clearTimeout(snoozeTimer.current);
    setModal(null);
    notify('Pengingat demonstrasi muncul dalam 5 menit selama sesi Azam tetap terbuka.');
    snoozeTimer.current = setTimeout(() => setModal({ type: 'blocker' }), 5 * 60 * 1000);
  };
  const visibleSettings = settings ? { ...settings, pro_entitlement: proAccess.entitlement,
    pro_preview: hasPro({ pro_entitlement: proAccess.entitlement }, now.getTime()) } : null;
  return <Context.Provider value={{ user, setUser, loading, authError, guest, google, linkGoogle, logout, settings: visibleSettings,
    proAccess: proAccess.entitlement, proAccessLoaded: proAccess.loaded, refreshProStatus: proAccess.refresh, billing,
    updateSettings, updateReadingProgress, syncOffline, pendingCheckins, checkinSyncState, notificationPermission, refreshNotificationPermission, screen, go, goBack, routeStack, surah, readerVerse, read, introDone, showIntro, setShowIntro, finishIntro,
    toast, notify, modal, setModal, checkinTutorialRequest, setCheckinTutorialRequest, requestCheckinTutorial,
    now, day, localMinute, month, setMonth, events, progress, prayers, tomorrowPrayers, daily, checkin, checking, snooze, alarms, saveAlarm, removeAlarm,
    blockerSchedule, blockerScheduleLoading, blockerScheduleLoaded }}>{children}</Context.Provider>;
}
export const useApp = () => useContext(Context);
