import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useApp } from '@/src/AppContext';
import { getLanguage, translate } from '@/src/i18n';
import { sunnahSlots, type SunnahKey } from '@/src/sunnah';
import { storage } from '@/src/utils/storage';
import { hasPro } from '@/src/pro';
import { cancelSunnahNotifications, sunnahNotificationKey } from '@/src/sunnah-notifications';
/** Pro: schedules today's sunnah prayer reminders (Tahajjud, Duha, Witr, Rawatib) on the device. */
export function SunnahNotifications() {
  const { user, settings, prayers, day } = useApp();
  const data = prayers.data; const keys: SunnahKey[] = settings?.sunnah_reminders || [];
  const signature = keys.join(',');
  const pro = hasPro(settings);
  const expiresAt = settings?.pro_entitlement?.expires_at;
  useEffect(() => {
    if (Platform.OS === 'web' || !user?.user_id) return;
    let cancelled = false;
    (async () => {
      const n = await import('expo-notifications');
      if (cancelled) return;
      await cancelSunnahNotifications(user.user_id, n);
      if (cancelled || !data || !settings?.notifications || !pro || !keys.length) return;
      if (!(await n.getPermissionsAsync()).granted) return;
      const local = new Intl.DateTimeFormat('en-GB', { timeZone: data.timezone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date());
      const [h, m, sec] = local.split(':').map(Number); const nowSec = h * 3600 + m * 60 + sec;
      const slots = sunnahSlots(data); const lang = getLanguage(); const ids: string[] = [];
      for (const key of keys) for (const slot of slots[key]) {
        if (cancelled) { for (const id of ids) await n.cancelScheduledNotificationAsync(id).catch(() => {}); return; }
        const [sh, sm] = slot.time.split(':').map(Number);
        const seconds = sh * 3600 + sm * 60 - nowSec;
        if (seconds <= 0 || Date.now() + seconds * 1000 >= Date.parse(expiresAt || '')) continue;
        ids.push(await n.scheduleNotificationAsync({ content: { title: `${translate(`sunnah.${key}` as any)} · ${slot.label[lang]}`, body: translate(`sunnah.${key}Desc` as any), sound: true, data: { type: 'sunnah', key } }, trigger: { type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, repeats: false, channelId: 'prayers' } }));
      }
      if (cancelled) { for (const id of ids) await n.cancelScheduledNotificationAsync(id).catch(() => {}); }
      else await storage.setItem(sunnahNotificationKey(user.user_id), ids as any);
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [user?.user_id, settings?.notifications, pro, expiresAt, signature, data, day]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
