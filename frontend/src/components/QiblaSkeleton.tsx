import React, { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import { Card } from '@/src/components/ui';
import { makeStyles, useTheme } from '@/src/theme';

function Placeholder({ style }: { style?: object }) {
  const { colors } = useTheme();
  return <View style={[{ backgroundColor: colors.solidStrong }, style]} />;
}

export const QiblaSkeleton = React.memo(function QiblaSkeleton({ size }: { size: number }) {
  const s = useStyles();
  const [opacity] = useState(() => new Animated.Value(0.58));

  useEffect(() => {
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: 850, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0.58, duration: 850, useNativeDriver: true }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);

  return <Animated.View testID="qibla-skeleton" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.container, { opacity }]}>
    <Placeholder style={s.modeBadge} />
    <View style={[s.dial, { width: size, height: size, borderRadius: size / 2 }]}>
      <View style={[s.outerRing, { borderRadius: size / 2 }]} />
      <View style={[s.innerRing, { width: size * 0.76, height: size * 0.76, borderRadius: size * 0.38 }]} />
      <View style={s.dialCenter}><Placeholder style={s.centerDot} /></View>
      <Placeholder style={[s.needle, { top: size * 0.13, left: size / 2 - 3.5, height: size * 0.34 }]} />
    </View>
    <Placeholder style={s.bearing} />
    <Placeholder style={s.status} />
    <Placeholder style={s.distance} />
    <Card style={s.infoCard}>
      <View style={s.infoRow}><Placeholder style={s.infoIcon} /><Placeholder style={s.infoText} /></View>
      <Placeholder style={s.slider} />
      <Placeholder style={s.infoCaption} />
    </Card>
    <Placeholder style={s.changeLocation} />
  </Animated.View>;
});

const useStyles = makeStyles(c => ({
  container: { alignItems: 'center', gap: 12 },
  modeBadge: { width: 140, height: 30, borderRadius: 15 },
  dial: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.solid, overflow: 'hidden' },
  outerRing: { position: 'absolute', width: '94%', height: '94%', borderWidth: 3, borderColor: c.borderStrong },
  innerRing: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: c.border },
  dialCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center', width: 44, height: 44, borderRadius: 22, backgroundColor: c.surfaceSecondary },
  centerDot: { width: 14, height: 14, borderRadius: 7 },
  needle: { position: 'absolute', width: 7, borderRadius: 4, backgroundColor: c.solidStrong },
  bearing: { width: 122, height: 44, borderRadius: 12, marginTop: 2 },
  status: { width: 180, height: 16, borderRadius: 8 },
  distance: { width: 128, height: 12, borderRadius: 6 },
  infoCard: { width: '100%', gap: 12 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoIcon: { width: 20, height: 20, borderRadius: 10 },
  infoText: { flex: 1, height: 14, borderRadius: 7 },
  slider: { width: '100%', height: 6, borderRadius: 3, marginVertical: 5 },
  infoCaption: { width: '72%', height: 11, borderRadius: 6 },
  changeLocation: { width: '100%', height: 48, borderRadius: 16 },
}));
