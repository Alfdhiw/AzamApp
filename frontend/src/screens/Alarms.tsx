import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Switch, View } from 'react-native';
import { useApp } from '@/src/AppContext';
import { makeStyles, useTheme } from '@/src/theme';
import { Alarm, describeRepeat, nextFire, openSystemAlarm, showTime, soonest, untilText } from '@/src/alarms';
import { getNativeAlarmTimingStatus, openNativeExactAlarmSettings } from '@/src/blocker';
import { Badge, Button, Card, Icon, IconBox, Page, Status, T, Tap } from '@/src/components/ui';
import { AnimatedCat } from '@/src/components/AnimatedCat';
import { useI18n } from '@/src/i18n';
import { screenText } from '@/src/screenText';
import { trialInfo } from '@/src/pro';

const META: Record<string, { ringsIn: string; passed: string; off: string }> = {
  id: { ringsIn: 'Berbunyi dalam', passed: 'Waktunya sudah lewat', off: 'Nonaktif' },
  en: { ringsIn: 'Rings in', passed: 'The time has passed', off: 'Off' },
  ms: { ringsIn: 'Berbunyi dalam', passed: 'Waktunya sudah berlalu', off: 'Tidak aktif' },
  ar: { ringsIn: 'يرنّ بعد', passed: 'انقضى الوقت', off: 'متوقف' },
};

export function Alarms() {
  const { alarms, saveAlarm, setModal, notify, now, settings, go, notificationPermission, refreshNotificationPermission } = useApp(); const s = useStyles(); const { colors } = useTheme();
  const { lang, t } = useI18n(); const tx = screenText(lang).alarms; const meta = META[lang] || META.id;
  const pro = trialInfo(settings).active;
  const list: Alarm[] = alarms.data || [];
  const next = soonest(list, now);
  const [timingStatus, setTimingStatus] = useState<{ supported: boolean; exactGranted: boolean; usingExact: boolean } | null>(null);
  const permission = Platform.OS === 'web' ? 'web' : notificationPermission === 'granted' ? 'granted' : notificationPermission === 'denied' ? 'denied' : 'missing';
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void refreshNotificationPermission();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void refreshNotificationPermission(); });
    return () => sub.remove();
  }, [refreshNotificationPermission]);
  const refreshTimingStatus = useCallback(async () => {
    if (Platform.OS !== 'android') { setTimingStatus(null); return; }
    setTimingStatus(await getNativeAlarmTimingStatus().catch(() => ({ supported: false, exactGranted: false, usingExact: false })));
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => { void refreshTimingStatus(); }, 0);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void refreshTimingStatus(); });
    return () => { clearTimeout(timer); sub.remove(); };
  }, [refreshTimingStatus]);
  const openForm = (alarm?: Alarm) => { if (!pro) { notify(t('pro.needTrial')); go('pro'); return; } setModal(alarm ? { type: 'alarm-form', alarm, title: tx.editTitle } : { type: 'alarm-form' }); };
  const toggle = async (a: Alarm, enabled: boolean) => {
    if (!pro) { notify(t('pro.needTrial')); go('pro'); return; }
    try {
      if (enabled && a.repeat === 'once' && !nextFire(a)) { setModal({ type: 'alarm-form', alarm: a, title: tx.editTitle }); notify(tx.passedPickNew); return; }
      await saveAlarm({ ...a, enabled }, a.id); notify(enabled ? tx.on(showTime(a.time)) : tx.off(showTime(a.time)));
    } catch (e: any) { notify(e.message); }
  };
  const remove = (a: Alarm) => setModal({ type: 'confirm-alarm-delete', alarm: a, title: 'Hapus alarm' });
  const toClock = async (a: Alarm) => { try { await openSystemAlarm(a); } catch { notify('Aplikasi Jam di HP belum bisa dibuka dari sini. Alarm notifikasi Azam tetap berjalan.'); } };
  return <Page title={tx.title} subtitle={tx.subtitle}
    right={<View style={s.headerActions}>
      {Platform.OS === 'web' && <Button testID="alarm-demo-button" title="Coba" icon="play-outline" variant="secondary" size="sm" onPress={() => setModal({ type: 'alarm', preview: true })} />}
      <Tap testID="alarm-add-button" style={[s.addButton, !pro && s.addLocked]} onPress={() => openForm()} accessibilityLabel={tx.addLabel}><Icon name={pro ? 'add' : 'lock-closed'} size={pro ? 24 : 18} color={pro ? colors.onBrandPrimary : colors.goldInk} /></Tap>
    </View>}>
    {!pro && <Card style={s.proGate} testID="alarms-pro-gate">
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><IconBox name="sparkles" bg={colors.gold} color={colors.goldInk} /><View style={{ flex: 1 }}><T size={15} weight="800">{t('alarm.proTitle')}</T><T size={12} muted>{t('alarm.proText')}</T></View></View>
      <Button title={t('pro.trialStart')} testID="alarms-pro-button" icon="sparkles" variant="gold" size="sm" onPress={() => go('pro')} />
    </Card>}
    <Card style={s.hero}><View style={s.heroArt}><AnimatedCat size={92} /></View><View style={{ flex: 1, gap: 4 }}>
      {next && pro ? <><Badge text={tx.nextBadge} icon="alarm-outline" /><T testID="alarms-next-time" size={34} weight="800" style={{ letterSpacing: -1.5 }}>{showTime(next.alarm.time)}</T><T size={12} weight="600">{next.alarm.label}</T><T testID="alarms-next-until" size={11} muted>{describeRepeat(next.alarm)} · {meta.ringsIn} {untilText(next.at, now)}</T></>
        : <><Badge text={pro ? tx.noneBadge : t('common.pro')} icon={pro ? 'moon-outline' : 'lock-closed'} gold={!pro} /><T size={16} weight="700">{tx.setFirst}</T><T size={11} muted>{tx.setFirstDesc}</T></>}
    </View></Card>
    {pro && permission !== 'granted' && permission !== 'web' && <Tap testID="alarms-permission-banner" style={s.warn} onPress={() => setModal({ type: 'notifications' })}><Icon name="notifications-off-outline" size={20} color={colors.warning} /><T size={12} weight="600" color={colors.warning} style={{ flex: 1 }}>{permission === 'denied' ? `${t('settings.notifDenied')} · Buka Pengaturan perangkat.` : tx.permissionBanner}</T><Icon name="chevron-forward" size={16} color={colors.warning} /></Tap>}
    {pro && Platform.OS === 'android' && timingStatus?.supported && <Card style={s.timingCard} testID="alarm-timing-status"><View style={s.timingHeader}><Icon name="time-outline" size={20} color={timingStatus.exactGranted ? colors.success : colors.warning} /><Badge text={timingStatus.exactGranted ? 'JADWAL TEPAT' : 'FALLBACK ANDROID'} gold={!timingStatus.exactGranted} /></View><T size={11} muted>{timingStatus.exactGranted ? 'Alarm menggunakan jadwal tepat dan diizinkan oleh Android.' : 'Fallback Android aktif; alarm tetap berjalan tetapi mungkin sedikit terlambat.'}</T>{!timingStatus.exactGranted && <Button testID="alarm-exact-settings-button" title="Buka Pengaturan" icon="settings-outline" variant="secondary" size="sm" onPress={() => void openNativeExactAlarmSettings().catch(() => notify('Pengaturan jadwal tepat belum dapat dibuka.'))} />}</Card>}
    {alarms.isLoading ? <Status loading /> : alarms.isError ? <Status error={alarms.error} retry={alarms.refetch} /> : !list.length ? <Card style={s.empty}><Icon name="alarm-outline" size={36} color={colors.muted} /><T size={15} weight="700" style={s.center}>{tx.emptyTitle}</T><T size={12} muted style={s.center}>{tx.emptyDesc}</T><Button testID="alarm-empty-add-button" title={pro ? tx.add : t('alarm.proButton')} icon={pro ? 'add-circle-outline' : 'sparkles'} variant={pro ? 'primary' : 'gold'} onPress={() => openForm()} /></Card>
      : list.map(a => { const at = a.enabled && pro ? nextFire(a, now) : null; const slug = a.id.slice(-6); return <Card key={a.id} testID={`alarm-card-${slug}`} style={[s.card, (!a.enabled || !pro) && s.cardOff]}>
        <Tap testID={`alarm-edit-${slug}`} style={s.mainRow} onPress={() => openForm(a)}>
          <View style={{ flex: 1, gap: 2 }}><T testID={`alarm-time-${slug}`} size={40} weight="800" color={a.enabled ? colors.onSurface : colors.muted} style={{ letterSpacing: -1.5 }}>{showTime(a.time)}</T>
            <T size={14} weight="700" numberOfLines={1} color={a.enabled ? colors.onSurface : colors.muted}>{a.label}</T>
            <View style={s.metaRow}><Icon name={a.repeat === 'once' ? 'calendar-outline' : 'repeat-outline'} size={13} color={colors.onBrandSecondary} /><T testID={`alarm-repeat-${slug}`} size={11} color={colors.onBrandSecondary}>{describeRepeat(a)}</T></View>
            <T size={11} muted>{at ? `${meta.ringsIn} ${untilText(at, now)} · “${a.phrase}”` : a.enabled ? meta.passed : meta.off}</T></View>
          <Switch testID={`alarm-switch-${slug}`} value={a.enabled && pro} onValueChange={(value) => toggle(a, value)} trackColor={{ false: colors.borderStrong, true: colors.brandPrimary }} thumbColor={colors.white} />
        </Tap>
        <View style={s.actions}>
          {Platform.OS === 'android' && <Tap testID={`alarm-clock-${slug}`} style={s.action} onPress={() => toClock(a)}><Icon name="phone-portrait-outline" size={16} color={colors.onBrandSecondary} /><T size={11} weight="700" color={colors.onBrandSecondary}>{tx.phoneClock}</T></Tap>}
          <Tap testID={`alarm-delete-${slug}`} style={s.action} onPress={() => remove(a)}><Icon name="trash-outline" size={16} color={colors.error} /><T size={11} weight="700" color={colors.error}>{tx.delete}</T></Tap>
        </View>
      </Card>; })}
    <Card style={s.info}><Icon name="information-circle-outline" size={20} color={colors.onBrandSecondary} /><T size={11} muted style={{ flex: 1 }}>{Platform.OS === 'web' ? tx.info.web : Platform.OS === 'android' ? tx.info.android : tx.info.ios}</T></Card>
  </Page>;
}
const useStyles = makeStyles(c => ({
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 }, addButton: { width: 44, height: 44, borderRadius: 16, backgroundColor: c.brandPrimary, alignItems: 'center', justifyContent: 'center' }, addLocked: { backgroundColor: c.gold },
  proGate: { gap: 14, borderColor: c.gold, backgroundColor: c.goldSoft },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.surface }, heroArt: { width: 96, height: 96, borderRadius: 30, backgroundColor: c.brandSecondary, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  warn: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 18, backgroundColor: c.goldSoft, borderWidth: 1, borderColor: c.gold },
  timingCard: { gap: 10, backgroundColor: c.surfaceSecondary }, timingHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 28 }, center: { textAlign: 'center' },
  card: { gap: 12 }, cardOff: { backgroundColor: c.surfaceSecondary }, mainRow: { flexDirection: 'row', alignItems: 'center', gap: 12 }, metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actions: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: c.divider, paddingTop: 12 }, action: { flex: 1, minHeight: 40, borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: c.glass },
  info: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.brandSecondary, borderColor: c.transparent },
}));
