import React, { useEffect, useState } from 'react';
import { Animated, ScrollView, StyleProp, View, ViewStyle, useWindowDimensions } from 'react-native';
import { Bg, Logo } from '@/src/components/ui';
import { makeStyles, useTheme } from '@/src/theme';

function Block({ style, color }: { style?: StyleProp<ViewStyle>; color?: string }) {
  const { colors } = useTheme();
  return <View style={[{ backgroundColor: color || colors.solidStrong }, style]} />;
}

export function HomeSkeleton() {
  const s = useStyles();
  const { width } = useWindowDimensions();
  const [opacity] = useState(() => new Animated.Value(0.58));
  const gap = Math.min(6, Math.max(1, width - 44) * 0.012);
  const cardWidth = Math.max(1, Math.min(112, Math.floor((Math.max(1, width - 44) - gap * 4) / 5)));

  useEffect(() => {
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: 850, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0.58, duration: 850, useNativeDriver: true }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);

  return <Bg>
    <Animated.View testID="home-skeleton" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1, opacity }}>
      <View style={s.header}>
        <Logo size={38} wordmark />
        <View style={s.headerRight}><Block style={s.locationBlock} /><Block style={s.settingsBlock} /></View>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>
        <View style={s.contentInner}>
          <View style={s.greeting}>
            <View style={s.greetingText}><Block style={s.greetingSmall} /><Block style={s.greetingLarge} /></View>
            <Block style={s.streak} />
          </View>

          <View style={s.hero}>
            <View style={s.heroContent}>
              <Block color="rgba(255,255,255,0.28)" style={s.heroEyebrow} />
              <View style={s.heroRow}>
                <View style={s.heroLabels}><Block color="rgba(255,255,255,0.32)" style={s.heroName} /><Block color="rgba(255,255,255,0.48)" style={s.heroTime} /></View>
                <Block color="rgba(255,255,255,0.24)" style={s.countdown} />
              </View>
              <Block color="rgba(255,255,255,0.24)" style={s.heroFooter} />
            </View>
          </View>

          <View style={s.prayerSection}>
            <View style={s.rowBetween}><Block style={s.sectionTitle} /><Block style={s.sectionMeta} /></View>
            <View style={[s.prayerRow, { gap }]}>{Array.from({ length: 5 }, (_, i) => <Block key={i} style={{ width: cardWidth, height: cardWidth / (448 / 600), borderRadius: Math.min(22, cardWidth * 0.22) }} />)}</View>
          </View>

          <Block style={s.nudge} />
          <View style={s.infoCard}>
            <Block style={s.art} /><View style={s.cardText}><Block style={s.badge} /><Block style={s.cardTitle} /><Block style={s.cardCaption} /></View>
          </View>
          <View style={s.infoCard}>
            <Block style={s.iconArt} /><View style={s.cardText}><Block style={s.badge} /><Block style={s.cardTitle} /><Block style={s.cardCaption} /></View>
          </View>

          <View style={s.quickRow}>{[0, 1, 2].map(i => <View key={i} style={s.quickCard}><Block style={s.quickIcon} /><Block style={s.quickTitle} /><Block style={s.quickCaption} /></View>)}</View>

          <Block style={s.proBanner} />
          <View style={s.dailySection}><View style={s.rowBetween}><Block style={s.sectionTitle} /><Block style={s.sectionMeta} /></View><View style={s.dailyCard}>
            <View style={s.rowBetween}><Block style={s.badge} /><Block style={s.share} /></View>
            <Block style={s.arabic} /><Block style={s.translation} /><Block style={s.translationShort} />
          </View></View>
        </View>
      </ScrollView>
    </Animated.View>
  </Bg>;
}

const useStyles = makeStyles(c => ({
  header: { paddingHorizontal: 22, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 72 },
  headerRight: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  locationBlock: { width: 102, height: 40, borderRadius: 14 },
  settingsBlock: { width: 42, height: 42, borderRadius: 14 },
  content: { paddingHorizontal: 22, paddingBottom: 24 },
  contentInner: { gap: 20 },
  greeting: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: 4 },
  greetingText: { flex: 1, gap: 7 },
  greetingSmall: { width: '55%', height: 12, borderRadius: 6 },
  greetingLarge: { width: '76%', height: 29, borderRadius: 8 },
  streak: { width: 87, height: 44, borderRadius: 16 },
  hero: { height: 236, borderRadius: 28, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: c.brandDeep },
  heroContent: { padding: 20, gap: 10 },
  heroEyebrow: { width: 110, height: 10, borderRadius: 5, marginBottom: 4 },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  heroLabels: { gap: 7 },
  heroName: { width: 92, height: 17, borderRadius: 6 },
  heroTime: { width: 148, height: 48, borderRadius: 10 },
  countdown: { width: 90, height: 34, borderRadius: 12, marginBottom: 8 },
  heroFooter: { width: '72%', height: 10, borderRadius: 5, marginTop: 2 },
  prayerSection: { gap: 12 },
  rowBetween: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { width: 95, height: 15, borderRadius: 6 },
  sectionMeta: { width: 72, height: 11, borderRadius: 5 },
  prayerRow: { flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'center', alignItems: 'center', paddingVertical: 4 },
  nudge: { height: 74, borderRadius: 22 },
  infoCard: { flexDirection: 'row', gap: 12, padding: 12, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, alignItems: 'center', minHeight: 96 },
  art: { width: 72, height: 72, borderRadius: 18 },
  iconArt: { width: 56, height: 56, borderRadius: 18 },
  cardText: { flex: 1, gap: 7 },
  badge: { width: 100, height: 18, borderRadius: 9 },
  cardTitle: { width: '76%', height: 14, borderRadius: 6 },
  cardCaption: { width: '90%', height: 11, borderRadius: 5 },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickCard: { flex: 1, padding: 12, borderRadius: 22, alignItems: 'center', gap: 7, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  quickIcon: { width: 52, height: 52, borderRadius: 17, marginBottom: 1 },
  quickTitle: { width: '78%', height: 12, borderRadius: 5 },
  quickCaption: { width: '64%', height: 9, borderRadius: 5 },
  proBanner: { height: 132, borderRadius: 24 },
  dailySection: { gap: 10 },
  dailyCard: { gap: 14, padding: 16, borderRadius: 20, backgroundColor: c.paper, borderWidth: 1, borderColor: c.paperBorder },
  share: { width: 40, height: 40, borderRadius: 12 },
  arabic: { width: '92%', height: 46, borderRadius: 8, alignSelf: 'flex-end' },
  translation: { width: '100%', height: 12, borderRadius: 6 },
  translationShort: { width: '68%', height: 12, borderRadius: 6 },
}));
