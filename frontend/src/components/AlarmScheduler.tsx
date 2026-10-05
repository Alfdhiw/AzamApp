import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useApp } from '@/src/AppContext';
import { Alarm, cancelAlarmNotifications, dismissPresentedAlarm, nextFire, scheduleSnooze, syncAlarmNotifications } from '@/src/alarms';
import { configureNativeDzikirAlarms, isNativeBlockerModuleAvailable, stopNativeDzikirAlarm } from '@/src/blocker';
import { hasPro } from '@/src/pro';

/**
 * Keeps the OS notification schedule in step with the saved alarms and routes taps on
 * alarm notifications (or their Tunda / Matikan actions) back into the app.
 */
export function AlarmScheduler() {
  const { user, alarms, saveAlarm, setModal, notify, settings, proAccessLoaded } = useApp();
  const list: Alarm[] | undefined = alarms.data;
  // Dhikr alarms require a verified trial / paid entitlement with a finite expiry.
  const pro = hasPro(settings);
  const proExpiresAt = pro ? Date.parse(settings.pro_entitlement.expires_at) : null;
  const proProof = settings?.pro_entitlement?.offline_proof || '';
  const listRef = useRef<Alarm[] | undefined>(list);
  useEffect(() => { listRef.current = list; }, [list]);
  const pending = useRef<string | null>(null);
  const finish = useCallback((a: Alarm) => { if (a.repeat === 'once' && a.enabled) void saveAlarm({ ...a, enabled: false }, a.id).catch(() => {}); }, [saveAlarm]);
  const open = (id: string) => {
    const alarm = listRef.current?.find(a => a.id === id);
    if (alarm) { pending.current = null; setModal({ type: 'alarm', alarm }); } else pending.current = id;
  };
  useEffect(() => {
    if (Platform.OS === 'web' || !list || !user?.user_id || !proAccessLoaded) return;
    let cancelled = false;
    if (pending.current) open(pending.current);
    // One-time alarms whose moment has passed are switched off so the list stays honest.
    for (const a of list) if (a.repeat === 'once' && a.enabled && !nextFire(a)) finish(a);
    const run = async () => {
      const alarms = pro ? list : [];
      const nativeCandidate = isNativeBlockerModuleAvailable();
      let result = await syncAlarmNotifications(user.user_id, alarms, { silent: nativeCandidate, expiresAt: proExpiresAt }).catch(() => 'no-permission' as const);
      if (cancelled) { await cancelAlarmNotifications(user.user_id).catch(() => {}); return; }
      let nativeTts = false;
      if (nativeCandidate && result === 'ok') {
        try { nativeTts = await configureNativeDzikirAlarms(alarms.filter(a => a.enabled).map(a => ({ id: a.id, label: a.label, time: a.time, repeat: a.repeat, date: a.date, weekdays: a.weekdays, phrase: a.phrase, snoozeMinutes: a.snooze_minutes, audioUri: a.custom_audio_uri || '' })), proExpiresAt, user.user_id, proProof); } catch { nativeTts = false; }
        if (!nativeTts && !cancelled) {
          // A missing/mismatched signing key must not look like a scheduled
          // native alarm or silently bypass proof checks via an MP3 notification.
          await syncAlarmNotifications(user.user_id, [], { expiresAt: null }).catch(() => {});
          if (alarms.some(a => a.enabled)) notify('Bukti Pro belum valid di perangkat. Aktifkan tanggal otomatis, perbarui aplikasi, lalu validasi Pro secara online.');
          return;
        }
      } else if (nativeCandidate) {
        await configureNativeDzikirAlarms([], null).catch(() => {});
      }
      if (!cancelled && result !== 'ok' && alarms.some(a => a.enabled)) notify('Alarm belum bisa dijadwalkan di perangkat ini.');
    };
    void run();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void run(); });
    return () => { cancelled = true; sub.remove(); };
  }, [finish, list, notify, pro, proAccessLoaded, proExpiresAt, proProof, user?.user_id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (Platform.OS === 'web' || !user) return;
    let subs: { remove: () => void }[] = []; let cancelled = false;
    const respond = (response: any) => {
      const data = response?.notification?.request?.content?.data; if (data?.type !== 'alarm') return;
      const alarm = listRef.current?.find(a => a.id === data.alarmId);
      const notificationId = response?.notification?.request?.identifier;
      if (response.actionIdentifier === 'snooze') { void dismissPresentedAlarm(notificationId); void stopNativeDzikirAlarm(); if (!hasPro(settings)) { notify('Akses Pro sudah berakhir. Alarm tidak dijadwalkan ulang.'); return; } if (alarm && user?.user_id) { void scheduleSnooze(user.user_id, alarm, proExpiresAt); notify(`Alarm ditunda ${alarm.snooze_minutes} menit.`); } return; }
      if (response.actionIdentifier === 'dismiss') { void dismissPresentedAlarm(notificationId); void stopNativeDzikirAlarm(); if (alarm) finish(alarm); return; }
      void dismissPresentedAlarm(notificationId); void stopNativeDzikirAlarm();
      open(data.alarmId);
    };
    (async () => {
      const n = await import('expo-notifications');
      n.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
      if (cancelled) return;
      subs = [
        n.addNotificationReceivedListener(event => { const data = event.request.content.data; if (data?.type === 'alarm' && AppState.currentState === 'active') { void dismissPresentedAlarm(event.request.identifier); void stopNativeDzikirAlarm(); open(String(data.alarmId)); } }),
        n.addNotificationResponseReceivedListener(respond),
      ];
      const last = await n.getLastNotificationResponseAsync().catch(() => null);
      if (last) { respond(last); await n.clearLastNotificationResponseAsync().catch(() => {}); }
    })().catch(() => {});
    return () => { cancelled = true; subs.forEach(s => s.remove()); };
  }, [finish, user, notify, setModal, settings]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
