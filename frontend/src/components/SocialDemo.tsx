import React, { useEffect, useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { makeStyles, useTheme } from '@/src/theme';
import { IMG } from '@/src/assets';
import { Button, Icon, T } from './ui';

export const PRAYER_ICONS: Record<string, string> = {
  Subuh: 'cloudy-night-outline',
  Zuhur: 'sunny-outline',
  Asar: 'partly-sunny-outline',
  Magrib: 'moon-outline',
  Isya: 'star-outline',
};

export const PRAYER_TIMES: Record<string, string> = {
  Subuh: '04.28', Zuhur: '11.48', Asar: '15.01', Magrib: '17.50', Isya: '18.59',
};

/** Long-press confirmation used by the blocker and alarm demos. */
export function HoldButton({
  done,
  label = 'Tahan 3 detik - Saya sudah salat',
  testID = 'demo-hold-button',
  duration = 3000,
  hint,
  holdingHint,
}: {
  done: () => void;
  label?: string;
  testID?: string;
  duration?: number;
  hint?: string;
  holdingHint?: string;
}) {
  const s = useStyles(); const { colors } = useTheme(); const [holding, setHolding] = useState(false); const [progressPct, setProgressPct] = useState(0);
  useEffect(() => {
    if (!holding) return undefined;
    const started = Date.now();
    const timer = setInterval(() => setProgressPct(Math.min(1, (Date.now() - started) / duration)), 50);
    return () => clearInterval(timer);
  }, [duration, holding]);
  const gesture = useMemo(() => Gesture.LongPress().minDuration(duration).maxDistance(70).runOnJS(true)
    .onBegin(() => { setHolding(true); setProgressPct(0); })
    .onStart(() => { done(); })
    .onFinalize(() => { setHolding(false); setProgressPct(0); }), [done, duration]);
  const secondsLeft = Math.max(1, Math.ceil((duration - progressPct * duration) / 1000));
  const buttonLabel = holding ? `Tahan ${secondsLeft} detik... Tetap khusyuk` : label;
  const buttonHint = holding
    ? (holdingHint || 'Memvalidasi kehadiran dan kesadaran salat...')
    : (hint || `Tekan dan tahan ${Math.ceil(duration / 1000)} detik untuk memvalidasi salat`);
  return <GestureDetector gesture={gesture}><View style={s.holdGroup}>
    <Animated.View testID={testID} accessible accessibilityLabel={`Tahan selama ${Math.ceil(duration / 1000)} detik untuk konfirmasi`} accessibilityRole="button" style={s.holdButton}>
      <LinearGradient colors={[colors.brandTertiary, colors.brandDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.holdBg} />
      <Animated.View style={[s.holdProgress, { width: `${progressPct * 100}%` }]} />
      <View style={s.holdContent}>
        <Svg width={25} height={25} viewBox="0 0 36 36" style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx="18" cy="18" r="14" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="3" />
          <Circle cx="18" cy="18" r="14" fill="none" stroke={colors.white} strokeWidth="3" strokeLinecap="round" strokeDasharray="88" strokeDashoffset={88 * (1 - progressPct)} />
        </Svg>
        <T size={14} weight="700" color={colors.onBrandPrimary}>{buttonLabel}</T>
      </View>
    </Animated.View>
    <T size={11} color={holding ? colors.gold : colors.heroMuted} style={s.holdHint}>{buttonHint}</T>
  </View></GestureDetector>;
}

/** A generic social feed mock, used purely for the blocker demonstration. */
export function SocialFeedMock() {
  const s = useStyles(); const { colors } = useTheme();
  return <View style={s.feed} pointerEvents="none">
    <View style={s.feedHeader}><T size={24} weight="800" color={colors.onPaper} style={{ fontStyle: 'italic' }}>Instagram</T><View style={{ flexDirection: 'row', gap: 16 }}><Icon name="heart-outline" color={colors.onPaper} /><Icon name="chatbubble-outline" color={colors.onPaper} /><Icon name="add-circle-outline" color={colors.onPaper} /></View></View>
    <View style={s.stories}>{['Kamu', 'Design Hub', 'Wander', 'Calm', 'Art'].map((n, i) => <View key={n} style={{ alignItems: 'center', gap: 4 }}><LinearGradient colors={[colors.gold, colors.instagram, colors.game]} style={s.storyRing}><View style={[s.storyInner, { backgroundColor: [colors.brandTertiary, colors.gold, colors.success, colors.instagram, colors.game][i] }]} /></LinearGradient><T size={9} color={colors.paperMuted}>{n}</T></View>)}</View>
    <View style={s.postHead}><View style={[s.avatar, { backgroundColor: colors.brandTertiary }]} /><View><T size={12} weight="700" color={colors.onPaper}>maya.studio</T><T size={9} color={colors.paperMuted}>Bandung, Indonesia</T></View></View>
    <Image source={IMG.heroBirds} style={s.postImage} />
    <View style={s.postActions}><Icon name="heart" color={colors.instagram} /><Icon name="chatbubble-outline" color={colors.onPaper} /><Icon name="paper-plane-outline" color={colors.onPaper} /><View style={{ flex: 1 }} /><Icon name="bookmark-outline" color={colors.onPaper} /></View>
    <T size={12} weight="700" color={colors.onPaper} style={{ paddingHorizontal: 14 }}>1.204 suka</T>
    <T size={11} color={colors.onPaper} style={{ paddingHorizontal: 14 }}><T size={11} weight="700" color={colors.onPaper}>maya.studio </T>Awal yang segar dan pikiran yang jernih.</T>
    <View style={s.feedTabs}>{['home', 'search', 'add-circle-outline', 'heart-outline', 'person-circle-outline'].map(n => <Icon key={n} name={n} color={colors.onPaper} size={24} />)}</View>
  </View>;
}

/** Prayer lock overlay used by the web demo and the Android preview button. */
export function PrayerLock({ prayer = 'Magrib', minutes = 10, onDone, onSnooze, verse, pro, footer, holdLabel, holdDuration }: any) {
  const s = useStyles(); const { colors } = useTheme();
  const resolvedHoldDuration = holdDuration || (String(holdLabel || '').includes('3 detik') ? 3000 : 5000);
  return <Animated.View entering={FadeIn.duration(450)} style={s.lock}>
    <LinearGradient colors={['#0C1520', colors.heroShade]} style={s.lockBg} />
    <View style={s.lockContent}>
      <View style={s.lockCard}>
        <View style={s.lockIcon}><Icon name={PRAYER_ICONS[prayer] || 'moon-outline'} size={42} color={colors.gold} /></View>
        <T size={12} weight="700" color={colors.gold} style={s.lockEyebrow}>WAKTU UNTUK BERJEDA</T>
        <T testID="demo-title" size={32} weight="800" color={colors.heroInk} style={s.lockTitle}>Saatnya {prayer}</T>
        <T size={58} weight="800" color={colors.gold} style={s.lockTime}>{PRAYER_TIMES[prayer] || '--.--'}</T>
        <T size={14} color={colors.heroMuted} style={s.lockDescription}>Aplikasi dijeda sampai kamu selesai dan mencatat salat.</T>
        <View style={s.lockStatus}><Icon name="hourglass-outline" size={14} color={colors.gold} /><T size={12} weight="600" color={colors.heroMuted}>Sisa waktu hening: <T size={12} weight="700" color={colors.heroInk}>{minutes} menit</T></T></View>
        {pro && verse && <View style={s.verse}><T arabic size={22} color={colors.heroInk} style={{ textAlign: 'center' }}>{verse.teksArab}</T><T size={11} color={colors.heroMuted} style={{ textAlign: 'center' }}>{verse.teksIndonesia}</T><T size={10} color={colors.onBrandSecondary}>QS. {verse.surah} : {verse.nomorAyat}</T></View>}
        <View style={s.lockActions}>
          <HoldButton done={onDone} duration={resolvedHoldDuration} label={holdLabel || 'Tahan 5 Detik untuk Konfirmasi'} hint={`Tekan dan tahan ${Math.ceil(resolvedHoldDuration / 1000)} detik untuk memvalidasi salat`} />
          {onSnooze && <Button testID="demo-snooze-button" title="Ingatkan nanti - 5 menit" variant="secondary" onPress={onSnooze} />}
          {footer}
        </View>
      </View>
    </View>
  </Animated.View>;
}

const useStyles = makeStyles(c => ({
  holdGroup: { width: '100%', alignItems: 'center', gap: 6 }, holdButton: { width: '100%', height: 54, borderRadius: 18, overflow: 'hidden', justifyContent: 'center' }, holdBg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, holdProgress: { position: 'absolute', top: 0, left: 0, bottom: 0, backgroundColor: c.brandDeep, opacity: 0.9 }, holdContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 14 }, holdHint: { textAlign: 'center' },
  feed: { flex: 1, backgroundColor: c.paper, paddingTop: 8 }, feedHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, height: 48 },
  stories: { flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 8 }, storyRing: { width: 58, height: 58, borderRadius: 29, padding: 3 }, storyInner: { flex: 1, borderRadius: 26, borderWidth: 2, borderColor: c.paper },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 }, avatar: { width: 32, height: 32, borderRadius: 16 }, postImage: { width: '100%', aspectRatio: 1.15 }, postActions: { flexDirection: 'row', gap: 14, paddingHorizontal: 14, paddingVertical: 10 },
  feedTabs: { marginTop: 'auto', flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.paperBorder },
  lock: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, lockBg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.96 }, lockContent: { flex: 1, paddingHorizontal: 22, justifyContent: 'center', alignItems: 'center' },
  lockCard: { width: '100%', maxWidth: 390, borderRadius: 32, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', backgroundColor: '#123F63', paddingHorizontal: 24, paddingTop: 36, paddingBottom: 28, alignItems: 'center', overflow: 'hidden' }, lockIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(229,169,60,0.18)', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }, lockEyebrow: { letterSpacing: 1.4, marginBottom: 8 }, lockTitle: { textAlign: 'center', marginBottom: 4 }, lockTime: { textAlign: 'center', marginBottom: 10, letterSpacing: -1 }, lockDescription: { textAlign: 'center', maxWidth: 280, lineHeight: 20, marginBottom: 8 }, lockStatus: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13, height: 34, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', marginBottom: 22 }, lockActions: { width: '100%', gap: 12 },
  verse: { marginTop: 0, marginBottom: 16, padding: 14, borderRadius: 18, backgroundColor: c.glass, alignItems: 'center', gap: 6, width: '100%' },
}));
