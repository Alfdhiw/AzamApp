import React, { useEffect, useReducer, useRef, useState } from 'react';
import { I18nManager, Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/src/i18n';
import { useTheme } from '@/src/theme';
import { storage } from '@/src/utils/storage';
import { initialTutorialState, prayerTutorialKey, toggleTutorialPrayer, tutorialLayout,
  type TutorialPrayer, type TutorialRect } from '@/src/prayer-checkin-tutorial';
import { prayerTutorialText } from '@/src/prayerTutorialText';
import { PrayerCheckinCard } from './PrayerCheckinCard';
import { Button, Icon, T, Tap } from './ui';

export function PrayerCheckinTutorial({ userId, prayers, anchor, onClose }: {
  userId: string; prayers: TutorialPrayer[]; anchor: TutorialRect; onClose: () => void;
}) {
  const { colors } = useTheme();
  const { lang, prayer } = useI18n();
  const tx = prayerTutorialText(lang);
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const root = useRef<View>(null);
  const [viewport, setViewport] = useState({ width: window.width, height: window.height, originY: 0 });
  const [state, toggle] = useReducer(toggleTutorialPrayer, initialTutorialState);
  const example = prayers.find(p => p.name === state.checked[state.checked.length - 1])
    || prayers.find(p => p.name === 'Asar') || prayers[0];
  // Persist only the guide flag; NEVER invoke checkin(), native unlock, or progress writes.
  useEffect(() => { void storage.setItem(prayerTutorialKey(userId), true); }, [userId]);
  const layout = tutorialLayout(viewport.width, viewport.height,
    { ...anchor, y: anchor.y - viewport.originY }, insets.top, insets.bottom, window.fontScale);
  const hole = layout.row;
  const cardStart = (hole.width - (layout.cardSize * 5 + layout.gap * 4)) / 2;
  const selectedIndex = Math.max(0, prayers.findIndex(p => p.name === example?.name));
  const visualIndex = I18nManager.isRTL ? 4 - selectedIndex : selectedIndex;
  const arrowX = hole.x + cardStart + visualIndex * (layout.cardSize + layout.gap) + layout.cardSize / 2 - 10;
  const shade = { backgroundColor: 'rgba(8, 26, 43, 0.72)' };

  return <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent
    onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
    <GestureHandlerRootView style={styles.root}>
      <View ref={root} collapsable={false} testID="prayer-checkin-tutorial" style={styles.root}
        accessibilityViewIsModal onAccessibilityEscape={onClose}
        onLayout={event => {
          const { width, height } = event.nativeEvent.layout;
          root.current?.measureInWindow((_x, y) => setViewport({ width, height, originY: y }));
        }}>
        {/* Four plain scrims create the spotlight without a blur/rendering loop. */}
        <View pointerEvents="none" style={[styles.scrim, shade, { top: 0, left: 0, right: 0, height: hole.y }]} />
        <View pointerEvents="none" style={[styles.scrim, shade, { top: hole.y + hole.height, left: 0, right: 0, bottom: 0 }]} />
        <View pointerEvents="none" style={[styles.scrim, shade, { top: hole.y, left: 0, width: hole.x, height: hole.height }]} />
        <View pointerEvents="none" style={[styles.scrim, shade, { top: hole.y, left: hole.x + hole.width, right: 0, height: hole.height }]} />
        <View testID="tutorial-prayer-row" style={[styles.row, { left: hole.x, top: hole.y,
          width: hole.width, height: hole.height, gap: layout.gap, backgroundColor: colors.pageBottom,
          borderColor: colors.gold }]}>
          {prayers.map(p => <View key={p.name} style={{ position: 'relative' }}>
            {state.step === 1 && p.name === example?.name && <View pointerEvents="none" style={[styles.focusRing,
              { borderColor: colors.goldText }]} />}
            <PrayerCheckinCard name={p.name} label={prayer(p.name)} time={p.time}
              testID={`tutorial-prayer-${p.name.toLowerCase()}`} accessibilityHint={tx.demoHint}
              done={state.checked.includes(p.name)} active={false} busy={false} size={layout.cardSize}
              onPress={() => toggle(p.name)} />
          </View>)}
        </View>
        <View pointerEvents="none" style={[styles.arrow, { left: arrowX,
          top: layout.arrowUp ? hole.y + hole.height - 1 : hole.y - 22 }]}>
          <Icon name={layout.arrowUp ? 'arrow-up' : 'arrow-down'} size={22} color={colors.gold} />
        </View>
        <View testID="tutorial-explanation" style={[styles.panel, { left: layout.panel.x, top: layout.panel.y,
          width: layout.panel.width, height: layout.panel.height, backgroundColor: colors.surfaceSecondary,
          borderColor: colors.border }]}>
          <ScrollView style={styles.copyScroll} contentContainerStyle={styles.copy} showsVerticalScrollIndicator={false}>
            <View style={styles.heading}>
              <View style={[styles.example, { backgroundColor: colors.goldSoft }]}>
                <Icon name="school-outline" size={13} color={colors.goldText} />
                <T size={10} weight="600" color={colors.goldText} style={{ flexShrink: 1 }}>{tx.example}</T>
              </View>
              <T size={10} muted>{tx.step} {state.step}/2</T>
            </View>
            <T testID="tutorial-title" accessibilityRole="header" accessibilityLiveRegion="polite"
              size={17} weight="700">{state.step === 1 ? tx.title : tx.doneTitle}</T>
            <T size={13} style={{ lineHeight: 19 }}>{state.step === 1 ? tx.tap : tx.done}</T>
            <T size={11} muted>{tx.safety}</T>
          </ScrollView>
          <Button testID={state.step === 1 ? 'tutorial-try-button' : 'tutorial-finish-button'}
            title={state.step === 1 ? tx.try : tx.finish} icon={state.step === 1 ? 'hand-left-outline' : 'checkmark'}
            onPress={() => state.step === 1 && example ? toggle(example.name) : onClose()} size="sm" style={{ minHeight: 44 }} />
          {state.step === 1 && <Tap testID="tutorial-skip-button" onPress={onClose} style={styles.skip}>
            <T size={12} weight="600" muted>{tx.skip}</T>
          </Tap>}
        </View>
      </View>
    </GestureHandlerRootView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1 }, scrim: { position: 'absolute' },
  row: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderRadius: 18 },
  focusRing: { position: 'absolute', top: 0, bottom: 0, left: -1, right: -1, borderWidth: 2, borderRadius: 14 },
  arrow: { position: 'absolute' },
  panel: { position: 'absolute', borderWidth: 1, borderRadius: 24, padding: 16, gap: 8 },
  copyScroll: { flex: 1, minHeight: 0 }, copy: { gap: 8, paddingBottom: 4 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  example: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 10, paddingVertical: 5,
    paddingHorizontal: 8, flexShrink: 1 },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
