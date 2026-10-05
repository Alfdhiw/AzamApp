import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useApp } from '@/src/AppContext';
import { makeStyles, useTheme } from '@/src/theme';
import { Alarm, describeRepeat, dismissAlarmNotifications, scheduleSnooze } from '@/src/alarms';
import { Badge, Bg, Button, Icon, T, Tap } from './ui';
import { HoldButton, PrayerLock, SocialFeedMock } from './SocialDemo';
import { AnimatedCat } from './AnimatedCat';
import { isNativeBlocker } from '@/src/blocker';
import { getCustomAlarmAudioForAlarm, type CustomAlarmAudio } from '@/src/custom-alarm-audio';
import { speakDzikir, stopDzikir } from '@/src/dzikir-audio';

export function DemoOverlay() {
  const { user, modal, setModal, notify, settings, daily, snooze, saveAlarm, checkin, day } = useApp(); const s = useStyles(); const { colors } = useTheme(); const insets = useSafeAreaInsets();
  const alarm = modal.type === 'alarm'; const real: Alarm | undefined = modal.alarm; const preview = !!modal.preview;
  const phrase = real?.phrase || settings.alarm_phrase;
  const player = useAudioPlayer(alarm && !preview ? require('../../assets/audio/dzikir_alarm.mp3') : null);
  const audioStatus = useAudioPlayerStatus(player);
  const [customAudio, setCustomAudio] = useState<CustomAlarmAudio | null>(null);
  const [loadedCustomAudioKey, setLoadedCustomAudioKey] = useState<string | null>(null);
  const customAlarmId = real?.id; const customAudioUserId = user?.user_id; const customAudioKey = alarm && !preview && customAlarmId && customAudioUserId ? `${customAudioUserId}:${customAlarmId}` : null;
  const customAudioLoaded = !customAudioKey || loadedCustomAudioKey === customAudioKey;
  const customPlayer = useAudioPlayer(customAudioLoaded ? customAudio?.uri || null : null);
  const customAudioStatus = useAudioPlayerStatus(customPlayer);
  const [speechPlaying, setSpeechPlaying] = useState(false);
  useEffect(() => {
    let active = true;
    if (!customAudioKey) return () => { active = false; };
    void getCustomAlarmAudioForAlarm(customAudioUserId, customAlarmId!).then(audio => { if (active) { setCustomAudio(audio); setLoadedCustomAudioKey(customAudioKey); } }).catch(() => { if (active) setLoadedCustomAudioKey(customAudioKey); });
    return () => { active = false; };
  }, [customAudioKey, customAlarmId, customAudioUserId]);
  useEffect(() => {
    let cancelled = false;
    if (alarm && !preview && customAudioLoaded) {
      if (customAudio) customPlayer.play();
      else void speakDzikir(phrase).then(ok => { if (cancelled) return; setSpeechPlaying(ok); if (!ok) player.play(); });
    }
    return () => { cancelled = true; void stopDzikir(); setSpeechPlaying(false); try { player.pause(); customPlayer.pause(); } catch { /* Player may already be disposed. */ } };
  }, [alarm, customAudio, customAudioLoaded, customPlayer, phrase, player, preview]);
  const close = () => { if (alarm) { player.pause(); customPlayer.pause(); } setModal(null); };
  const toggleAudio = () => {
    if (customAudio) {
      if (customAudioStatus.playing) { customPlayer.pause(); return; }
      if (customAudioStatus.didJustFinish) void customPlayer.seekTo(0);
      customPlayer.play();
      return;
    }
    if (speechPlaying) { void stopDzikir(); setSpeechPlaying(false); return; }
    if (audioStatus.playing) { player.pause(); return; }
    void speakDzikir(phrase).then(ok => { setSpeechPlaying(ok); if (!ok) { if (audioStatus.didJustFinish) void player.seekTo(0); player.play(); } });
  };
  const stopAudio = () => { void stopDzikir(); setSpeechPlaying(false); player.pause(); void player.seekTo(0); customPlayer.pause(); void customPlayer.seekTo(0); };
  const finishAlarm = () => { if (real && !preview) { void dismissAlarmNotifications(); if (real.repeat === 'once' && real.enabled) void saveAlarm({ ...real, enabled: false }, real.id).catch(() => {}); } };
  const nativeBlocker = isNativeBlocker && !!modal.nativeBlocker;
  const nativePreview = nativeBlocker && !!modal.preview;
  const done = async () => {
    if (nativeBlocker && !nativePreview) { await checkin(modal.prayer || 'Magrib', modal.date || day); notify('Alhamdulillah. Blokir salat ini sudah dibuka.'); return; }
    close(); finishAlarm(); notify(alarm ? 'Alhamdulillah. Awali hari dengan niat baik.' : 'Jeda selesai. Catat salatmu di Beranda setelah menunaikannya.');
  };
  const snoozeAlarm = async () => { if (!real) return; const expiry = settings?.pro_entitlement?.expires_at ? Date.parse(settings.pro_entitlement.expires_at) : 0; const ok = preview || !user?.user_id ? true : await scheduleSnooze(user.user_id, real, expiry).catch(() => false); if (!preview) void dismissAlarmNotifications(); close(); notify(ok ? `Alarm ditunda ${real.snooze_minutes} menit.` : 'Tunda memerlukan izin notifikasi dan akses Pro aktif. Alarm ditutup.'); };
  if (alarm) return <Bg style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
    <View style={s.top}><Badge text={real && !preview ? 'ALARM BERBUNYI' : real ? 'PRATINJAU ALARM' : 'DEMONSTRASI ALARM'} icon={real && !preview ? 'alarm' : 'sparkles-outline'} /><Tap testID="demo-close-button" style={s.close} onPress={close}><Icon name="close" size={22} /></Tap></View>
    <Animated.View entering={FadeInDown.duration(500)} style={s.alarmBody}>
      <View style={s.alarmArt}><AnimatedCat size={200} /></View>
      <T size={12} weight="700" color={colors.onBrandSecondary}>{real ? real.label.toUpperCase() : 'AWALI HARI DENGAN SYUKUR'}</T>
      <T testID="demo-title" size={32} weight="800" style={s.center}>Selamat pagi,{"\n"}hati yang baik.</T>
      <T testID="alarm-ring-time" size={56} weight="800" color={colors.brandTertiary} style={{ letterSpacing: -2 }}>{(real?.time || settings.alarm_time).replace(':', '.')}</T>
      {real && <T size={12} muted>{describeRepeat(real)}</T>}
      <View style={s.phrase}><Icon name="mic-outline" size={18} color={colors.gold} /><T size={20} weight="700">{real?.phrase || settings.alarm_phrase}</T></View>
      {!preview && <View style={s.audioActions}><Tap testID="alarm-audio-toggle-button" style={s.audioAction} onPress={toggleAudio}><Icon name={customAudioStatus.playing || speechPlaying || audioStatus.playing ? 'pause' : 'play'} size={16} color={colors.onBrandSecondary} /><T size={11} weight="700" color={colors.onBrandSecondary}>{customAudioStatus.playing || speechPlaying || audioStatus.playing ? 'Jeda suara' : 'Putar suara'}</T></Tap><Tap testID="alarm-audio-stop-button" style={s.audioAction} onPress={stopAudio}><Icon name="stop" size={16} color={colors.onBrandSecondary} /><T size={11} weight="700" color={colors.onBrandSecondary}>Hentikan</T></Tap></View>}
      <T size={12} muted style={s.center}>Ucapkan dzikir yang tampil sebagai pengingat pribadi, lalu tahan tombol untuk mematikan alarm.</T>
    </Animated.View>
    <View style={s.bottom}>{real && <Button testID="alarm-snooze-button" title={`Tunda ${real.snooze_minutes} menit`} icon="moon-outline" variant="secondary" onPress={snoozeAlarm} />}<HoldButton done={done} label="Tahan 3 detik · Matikan alarm" holdingHint="Memvalidasi kehadiran dan kesadaran dzikir..." hint="Tekan dan tahan 3 detik untuk memvalidasi kehadiran dan kesadaran dzikir" /><T size={10} muted style={s.center}>Suara diputar sebagai pengingat. Azam tidak merekam atau memverifikasi ucapanmu.</T></View>
  </Bg>;
  if (nativeBlocker) return <View style={{ flex: 1, backgroundColor: colors.paper }}>
    <View style={{ flex: 1, paddingTop: insets.top }}><SocialFeedMock /></View>
    <PrayerLock prayer={modal.prayer || 'Magrib'} minutes={settings.reminder_minutes ?? 10} onDone={done} pro={modal.pro} verse={daily.data}
      footer={<T size={10} color={colors.muted} style={s.center}>{nativePreview ? 'Pratinjau overlay Android. Pemblokiran sistem aktif setelah izin Aksesibilitas dinyalakan.' : 'Pemblokiran sistem aktif. Tahan tombol setelah salat untuk kembali ke aplikasi sebelumnya.'}</T>} />
    <View style={{ height: insets.bottom, backgroundColor: colors.heroShade }} />
  </View>;
  return <View style={{ flex: 1, backgroundColor: colors.paper }}>
    <View style={{ flex: 1, paddingTop: insets.top }}><SocialFeedMock /></View>
    <PrayerLock prayer={modal.prayer || 'Magrib'} minutes={settings.reminder_minutes ?? 10} onDone={done} onSnooze={nativeBlocker ? undefined : snooze} pro={modal.pro} verse={daily.data}
      footer={<View style={{ gap: 6, alignItems: 'center' }}><Tap testID="demo-close-button" onPress={close} style={{ minHeight: 40, justifyContent: 'center' }}><T size={12} weight="700" color={colors.heroMuted}>Lewati darurat</T></Tap><T size={10} color={colors.muted} style={s.center}>Demonstrasi di dalam Azam · aplikasi lain belum diblokir.</T></View>} />
    <View style={{ height: insets.bottom, backgroundColor: colors.heroShade }} />
  </View>;
}
const useStyles = makeStyles(c => ({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 22 }, close: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: c.glass },
  alarmBody: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 26 }, alarmArt: { width: 220, height: 220, borderRadius: 72, marginBottom: 8, backgroundColor: c.brandSecondary, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, center: { textAlign: 'center' },
  phrase: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 18, backgroundColor: c.glass, borderWidth: 1, borderColor: c.border },
  bottom: { gap: 12, padding: 22 }, audioActions: { flexDirection: 'row', gap: 8 }, audioAction: { flex: 1, minHeight: 40, borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: c.glass, borderWidth: 1, borderColor: c.border },
}));
