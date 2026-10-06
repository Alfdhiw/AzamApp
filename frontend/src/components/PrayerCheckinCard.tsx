import React, { useEffect, useRef } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { PRAYER_BUTTON_BACKGROUNDS } from '@/src/assets';
import { Icon, T, Tap } from './ui';

const ART_ASPECT_RATIO = 448 / 600;

export function PrayerCheckinCard({ name, label, time, done, active, busy, size, onPress, testID, accessibilityHint }: {
  name: string; label: string; time: string; done: boolean; active: boolean;
  busy: boolean; size: number; onPress: () => void; testID?: string; accessibilityHint?: string;
}) {
  const previousDone = useRef(done);
  const scale = useSharedValue(done ? 1 : 0);
  useEffect(() => {
    if (done && !previousDone.current) {
      scale.value = withSequence(
        withTiming(1.15, { duration: 180, reduceMotion: ReduceMotion.System }),
        withTiming(1, { duration: 140, reduceMotion: ReduceMotion.System }),
      );
    } else if (!done) {
      scale.value = withTiming(0, { duration: 100, reduceMotion: ReduceMotion.System });
    }
    previousDone.current = done;
  }, [done, scale]);
  const badgeAnimation = useAnimatedStyle(() => ({
    opacity: Math.min(1, scale.value), transform: [{ scale: scale.value }],
  }));
  const asset = PRAYER_BUTTON_BACKGROUNDS[name as keyof typeof PRAYER_BUTTON_BACKGROUNDS] || PRAYER_BUTTON_BACKGROUNDS.Zuhur;
  // Typography and badge scale with the five-column layout, including narrow phones.
  const timeSize = Math.min(16, size * 0.18);
  const labelSize = Math.min(14, size * 0.16);
  const badgeSize = Math.min(22, size * 0.24);
  return <Tap testID={testID || `prayer-checkin-${name.toLowerCase()}`} onPress={onPress} disabled={busy}
    accessibilityRole="checkbox" accessibilityState={{ checked: done, disabled: busy }}
    accessibilityLabel={`${label}, ${time}, ${done ? 'sudah salat' : 'belum salat'}`}
    accessibilityHint={accessibilityHint}
    style={[styles.card, { width: size, height: size / ART_ASPECT_RATIO }]}>
      <Image source={asset} resizeMode="contain" style={[StyleSheet.absoluteFill, styles.background]} accessible={false} />
      <View style={styles.copy} pointerEvents="none">
        <T size={timeSize} weight="600" color="#FFFFFF" numberOfLines={1}
          adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.1}
          style={[styles.text, styles.time, { lineHeight: timeSize * 1.1 }]}>{time.replace(':', '.')}</T>
        <T size={labelSize} weight="600" color="#FFFFFF" numberOfLines={1}
          adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.1}
          style={[styles.text, { lineHeight: labelSize * 1.1 }]}>{label}</T>
      </View>
      {active && <View testID={`prayer-current-${name.toLowerCase()}`} pointerEvents="none" style={[styles.current, { width: size * 0.15 }]} />}
      <Animated.View testID={`prayer-checkmark-${name.toLowerCase()}`} pointerEvents="none"
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[styles.badge, { width: badgeSize, height: badgeSize, borderRadius: badgeSize / 2 }, badgeAnimation]}>
        <LinearGradient colors={['#B3F495', '#4BB866', '#207B49']} style={styles.badgeSurface}>
          <Icon name="checkmark" size={badgeSize * 0.66} color="#FFFFFF" />
        </LinearGradient>
      </Animated.View>
  </Tap>;
}

const styles = StyleSheet.create({
  card: { position: 'relative', flexShrink: 1, minWidth: 0 },
  background: { width: '100%', height: '100%' },
  copy: { position: 'absolute', top: '59%', bottom: '6%', left: '15%', right: '15%', justifyContent: 'center', alignItems: 'center' },
  text: { width: '100%', textAlign: 'center', flexShrink: 1, textShadowColor: 'rgba(25,49,64,0.4)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  time: { fontVariant: ['tabular-nums'] },
  current: { position: 'absolute', bottom: '7%', alignSelf: 'center', height: 2, borderRadius: 2, backgroundColor: '#FFFFFF' },
  badge: { position: 'absolute', top: '7%', right: '14%', overflow: 'hidden', borderColor: '#DBFFCE', borderWidth: 1 },
  badgeSurface: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
