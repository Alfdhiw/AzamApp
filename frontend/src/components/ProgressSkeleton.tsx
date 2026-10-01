import React, { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Card, Paper } from '@/src/components/ui';
import { makeStyles, useTheme } from '@/src/theme';

function Block({ style, color }: { style?: object; color?: string }) {
  const { colors } = useTheme();
  return <View style={[{ backgroundColor: color || colors.solidStrong }, style]} />;
}

export const ProgressSkeleton = React.memo(function ProgressSkeleton({ showSyncStatus }: { showSyncStatus: boolean }) {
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

  return <Animated.View testID="progress-skeleton" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.content, { opacity }]}>
    {showSyncStatus && <Card style={s.syncCard}><Block style={s.syncIcon} /><View style={s.syncCopy}><Block style={s.syncTitle} /><Block style={s.syncCaption} /></View></Card>}

    <Card style={s.streakHero}>
      <LinearGradient colors={['#F8E6AD', '#E8B85D', '#C98227']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.heroBg} />
      <View style={s.streakCopy}><Block color="rgba(255,250,235,0.78)" style={s.streakPill} /><View style={s.streakNumber}><Block color="rgba(90,55,17,0.2)" style={s.streakValue} /><Block color="rgba(90,55,17,0.18)" style={s.streakLabel} /></View><Block color="rgba(90,55,17,0.16)" style={s.streakCaption} /></View>
      <View style={s.levelCircle}><View style={s.levelCloud}><Block color="rgba(124,85,28,0.17)" style={s.levelLock} /></View></View>
    </Card>

    <View style={s.statsRow}>{[0, 1, 2].map(i => <Card key={i} style={s.stat}><Block style={s.statIcon} /><Block style={s.statValue} /><Block style={s.statLabel} /></Card>)}</View>

    <View style={s.sectionRow}><Block style={s.sectionTitle} /><Block style={s.sectionAction} /></View>
    <View style={s.achievementCard}><Block style={s.achievementBadge} /><Block style={s.achievementTitle} /><Block style={s.achievementCaption} /><Block style={s.achievementTrack} /><Block style={s.achievementMeta} /></View>
    <View style={s.dots}>{[0, 1, 2, 3].map(i => <Block key={i} style={[s.dot, i === 0 && s.dotActive]} />)}</View>

    <Paper style={s.calendar}>
      <View style={s.monthRow}><View style={s.monthLabel}><Block style={s.calendarIcon} /><Block style={s.monthTitle} /></View><View style={s.monthActions}><Block style={s.monthButton} /><Block style={s.monthButton} /></View></View>
      <View style={s.weekdays}>{Array.from({ length: 7 }, (_, i) => <View key={i} style={s.weekday}><Block style={s.weekdayLabel} /></View>)}</View>
      <View style={s.calendarGrid}>{Array.from({ length: 35 }, (_, i) => <View key={i} style={s.dayCell}><Block style={s.dayNumber} /><Block style={s.dayDot} /></View>)}</View>
      <View style={s.legend}>{[0, 1, 2, 3].map(i => <View key={i} style={s.legendItem}><Block style={s.legendDot} /><Block style={s.legendLabel} /></View>)}</View>
    </Paper>

    <Block style={s.sectionTitle} />
    <Card style={s.eventsCard}>{[0, 1, 2].map(i => <View key={i} style={s.eventRow}><Block style={s.eventIcon} /><View style={s.eventCopy}><Block style={s.eventTitle} /><Block style={s.eventCaption} /></View><Block style={s.eventCountdown} /></View>)}</Card>

    <Card style={s.chart}><Block style={s.sectionTitle} /><View style={s.chartBars}>{[0, 1, 2, 3, 4, 5, 6].map((item, i) => <View key={item} style={s.barColumn}><Block style={[s.barTrack, { height: 58 + ((i * 13) % 30) }]} /><Block style={s.barLabel} /></View>)}</View></Card>
    <Block style={s.shareButton} />
    <View style={s.note}><Block style={s.noteLine} /><Block style={s.noteLineShort} /></View>
  </Animated.View>;
});

const useStyles = makeStyles(c => ({
  content: { gap: 20 },
  syncCard: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 17 },
  syncIcon: { width: 22, height: 22, borderRadius: 11 }, syncCopy: { flex: 1, gap: 6 }, syncTitle: { width: '42%', height: 12, borderRadius: 6 }, syncCaption: { width: '74%', height: 10, borderRadius: 5 },
  streakHero: { flexDirection: 'row', alignItems: 'center', gap: 10, overflow: 'hidden', padding: 20, minHeight: 142, borderColor: '#E3B65C' },
  heroBg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, streakCopy: { flex: 1, gap: 7 }, streakPill: { width: 190, height: 25, borderRadius: 11 },
  streakNumber: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' }, streakValue: { width: 65, height: 62, borderRadius: 12 }, streakLabel: { width: 94, height: 20, borderRadius: 8, marginBottom: 12 }, streakCaption: { width: '90%', height: 11, borderRadius: 6 },
  levelCircle: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,250,235,0.45)', borderWidth: 3, borderColor: 'rgba(255,250,235,0.7)' },
  levelCloud: { width: 51, height: 39, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,250,235,0.65)' }, levelLock: { width: 18, height: 19, borderRadius: 5 },
  statsRow: { flexDirection: 'row', gap: 9 }, stat: { flex: 1, alignItems: 'center', paddingHorizontal: 3, paddingVertical: 16, gap: 6, borderRadius: 20 }, statIcon: { width: 20, height: 20, borderRadius: 10 }, statValue: { width: 42, height: 25, borderRadius: 8 }, statLabel: { width: '86%', height: 9, borderRadius: 5 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, sectionTitle: { width: 164, height: 17, borderRadius: 7 }, sectionAction: { width: 48, height: 12, borderRadius: 6 },
  achievementCard: { minHeight: 330, borderRadius: 26, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20, overflow: 'hidden', backgroundColor: c.brandDeep }, achievementBadge: { width: 115, height: 23, borderRadius: 12 }, achievementTitle: { width: 125, height: 28, borderRadius: 9 }, achievementCaption: { width: '78%', height: 30, borderRadius: 7 }, achievementTrack: { width: '70%', height: 6, borderRadius: 3, marginTop: 8 }, achievementMeta: { width: 70, height: 11, borderRadius: 5 },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center' }, dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.glassStrong }, dotActive: { width: 18, backgroundColor: c.brandTertiary },
  calendar: { gap: 14 }, monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, monthLabel: { flexDirection: 'row', alignItems: 'center', gap: 8 }, calendarIcon: { width: 18, height: 18, borderRadius: 5 }, monthTitle: { width: 124, height: 15, borderRadius: 6 }, monthActions: { flexDirection: 'row', gap: 4 }, monthButton: { width: 36, height: 40, borderRadius: 10 },
  weekdays: { flexDirection: 'row' }, weekday: { width: '14.2857%', alignItems: 'center' }, weekdayLabel: { width: 22, height: 10, borderRadius: 5 }, calendarGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }, dayCell: { width: '14.2857%', height: 46, justifyContent: 'center', alignItems: 'center', gap: 5, borderRadius: 13 }, dayNumber: { width: 12, height: 12, borderRadius: 6 }, dayDot: { width: 5, height: 5, borderRadius: 3 }, legend: { flexDirection: 'row', justifyContent: 'center', gap: 11, paddingTop: 4 }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 }, legendDot: { width: 6, height: 6, borderRadius: 3 }, legendLabel: { width: 37, height: 9, borderRadius: 5 },
  eventsCard: { gap: 4, padding: 14 }, eventRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.divider }, eventIcon: { width: 42, height: 42, borderRadius: 14 }, eventCopy: { flex: 1, gap: 6 }, eventTitle: { width: '72%', height: 14, borderRadius: 6 }, eventCaption: { width: '92%', height: 10, borderRadius: 5 }, eventCountdown: { width: 52, height: 42, borderRadius: 12 },
  chart: { gap: 16 }, chartBars: { flexDirection: 'row', gap: 8, justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: 8 }, barColumn: { flex: 1, alignItems: 'center', gap: 8, justifyContent: 'flex-end' }, barTrack: { width: '65%', borderRadius: 8, backgroundColor: c.solidStrong }, barLabel: { width: 22, height: 9, borderRadius: 5 }, shareButton: { height: 54, borderRadius: 18 }, note: { alignItems: 'center', gap: 6 }, noteLine: { width: '88%', height: 10, borderRadius: 5 }, noteLineShort: { width: '60%', height: 10, borderRadius: 5 },
}));
