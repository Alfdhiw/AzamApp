import React, { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import { Card } from '@/src/components/ui';
import { makeStyles, useTheme } from '@/src/theme';

function Block({ style, color }: { style?: object; color?: string }) {
  const { colors } = useTheme();
  return <View style={[{ backgroundColor: color || colors.solidStrong }, style]} />;
}

export const BlockerSkeleton = React.memo(function BlockerSkeleton() {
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

  return <Animated.View testID="blocker-skeleton" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.content, { opacity }]}>
    <View style={s.hero}>
      <View style={s.heroBody}>
        <View style={s.badgeRow}><Block color="rgba(255,255,255,0.25)" style={s.badge} /><Block color="rgba(255,255,255,0.2)" style={s.statusBadge} /></View>
        <View style={s.heroMain}><View style={s.heroCopy}><Block color="rgba(255,255,255,0.3)" style={s.heroTitle} /><Block color="rgba(255,255,255,0.2)" style={s.heroSub} /></View><Block color="rgba(255,255,255,0.24)" style={s.toggle} /></View>
        <View style={s.nextRow}><Block color="rgba(255,255,255,0.25)" style={s.nextIcon} /><View style={s.nextCopy}><Block color="rgba(255,255,255,0.2)" style={s.nextLabel} /><Block color="rgba(255,255,255,0.3)" style={s.nextValue} /></View></View>
        <View style={s.statRow}>{[0, 1, 2].map(i => <View key={i} style={s.stat}><Block color="rgba(255,255,255,0.25)" style={s.statNumber} /><Block color="rgba(255,255,255,0.18)" style={s.statLabel} /></View>)}</View>
      </View>
    </View>

    <Card style={s.card}>
      <View style={s.heading}><Block style={s.headingIcon} /><View style={s.headingCopy}><Block style={s.headingTitle} /><Block style={s.headingSub} /></View></View>
      <View style={s.segment}>{[0, 1, 2, 3].map(i => <Block key={i} style={s.segmentItem} />)}</View>
      <View style={s.heading}><Block style={s.headingIcon} /><View style={s.headingCopy}><Block style={s.headingTitle} /><Block style={s.headingSubShort} /></View></View>
      <View style={s.prayerRow}>{[0, 1, 2, 3, 4].map(i => <View key={i} style={s.prayerChip}><Block style={s.prayerIcon} /><Block style={s.prayerLabel} /></View>)}</View>
    </Card>

    <Card style={s.card}>
      <View style={s.heading}><Block style={s.headingIcon} /><View style={s.headingCopy}><Block style={s.headingTitle} /><Block style={s.headingSub} /></View></View>
      <View style={s.appGrid}>{Array.from({ length: 7 }, (_, i) => <View key={i} style={s.appTile}><Block style={s.appIcon} /><Block style={s.appLabel} /><Block style={s.appMeta} /></View>)}</View>
      <View style={s.heading}><Block style={s.headingIcon} /><View style={s.headingCopy}><Block style={s.headingTitle} /><Block style={s.headingSub} /></View></View>
      <View style={s.appGrid}>{[0, 1, 2].map(i => <View key={i} style={s.appTile}><Block style={s.appIcon} /><Block style={s.appLabel} /><Block style={s.appMeta} /></View>)}</View>
      <Block style={s.demoButton} />
      <Block style={s.note} />
    </Card>

    <Card style={s.card}><View style={s.alarmRow}><Block style={s.alarmArt} /><View style={s.alarmCopy}><Block style={s.badge} /><Block style={s.headingTitle} /><Block style={s.headingSub} /></View></View><Block style={s.demoButton} /></Card>
    <View style={s.featureRow}><Block style={s.featureArt} /><View style={s.alarmCopy}><Block style={s.headingTitle} /><Block style={s.headingSub} /></View></View>
  </Animated.View>;
});

const useStyles = makeStyles(c => ({
  content: { gap: 20 },
  hero: { minHeight: 240, borderRadius: 28, justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: c.heroShade },
  heroBody: { padding: 18, gap: 12 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { width: 54, height: 24, borderRadius: 12 },
  statusBadge: { width: 142, height: 24, borderRadius: 12 },
  heroMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroCopy: { flex: 1, gap: 8 },
  heroTitle: { width: '76%', height: 26, borderRadius: 8 },
  heroSub: { width: '92%', height: 11, borderRadius: 6 },
  toggle: { width: 94, height: 44, borderRadius: 24 },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  nextIcon: { width: 30, height: 30, borderRadius: 10 },
  nextCopy: { flex: 1, gap: 6 },
  nextLabel: { width: 108, height: 9, borderRadius: 5 },
  nextValue: { width: '78%', height: 13, borderRadius: 6 },
  statRow: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  statNumber: { width: 34, height: 15, borderRadius: 6 },
  statLabel: { width: 46, height: 10, borderRadius: 5 },
  card: { gap: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headingIcon: { width: 40, height: 40, borderRadius: 14 },
  headingCopy: { flex: 1, gap: 6 },
  headingTitle: { width: '62%', height: 15, borderRadius: 6 },
  headingSub: { width: '84%', height: 11, borderRadius: 5 },
  headingSubShort: { width: '45%', height: 11, borderRadius: 5 },
  segment: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 20, backgroundColor: c.glass, borderWidth: 1, borderColor: c.border },
  segmentItem: { flex: 1, height: 60, borderRadius: 16 },
  prayerRow: { flexDirection: 'row', gap: 6 },
  prayerChip: { flex: 1, minHeight: 84, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: c.glass, borderWidth: 1, borderColor: c.border },
  prayerIcon: { width: 40, height: 40, borderRadius: 13 },
  prayerLabel: { width: 34, height: 9, borderRadius: 5 },
  appGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  appTile: { width: '22.5%', minHeight: 96, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: c.glass, borderWidth: 1, borderColor: c.border },
  appIcon: { width: 46, height: 46, borderRadius: 15 },
  appLabel: { width: '70%', height: 10, borderRadius: 5 },
  appMeta: { width: '62%', height: 8, borderRadius: 4 },
  demoButton: { width: '100%', height: 54, borderRadius: 18 },
  note: { width: '90%', height: 10, borderRadius: 5, alignSelf: 'center' },
  alarmRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  alarmArt: { width: 72, height: 72, borderRadius: 22 },
  alarmCopy: { flex: 1, gap: 8 },
  featureRow: { padding: 16, borderRadius: 24, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureArt: { width: 64, height: 64, borderRadius: 20 },
}));
