import React, { useState } from 'react';
import { Image, I18nManager, StyleSheet, View } from 'react-native';
import { useI18n } from '@/src/i18n';
import { useTheme } from '@/src/theme';
import { ACCESSIBILITY_GUIDE_IDS, accessibilityGuideStep } from '@/src/accessibility-guide';
import { accessibilityGuideText } from '@/src/accessibilityGuideText';
import { Icon, T, Tap } from './ui';

// Bundled locally: the permission guide works offline and never contacts an image host.
const SCREENS = [
  require('../../assets/images/accessibility-guide/01-settings.png'),
  require('../../assets/images/accessibility-guide/02-accessibility.png'),
  require('../../assets/images/accessibility-guide/03-downloaded-apps.png'),
  require('../../assets/images/accessibility-guide/04-azam-service.png'),
  require('../../assets/images/accessibility-guide/05-enable-toggle.png'),
] as const;

export function AccessibilityPermissionGuide() {
  const { colors } = useTheme();
  const { lang } = useI18n();
  const tx = accessibilityGuideText(lang);
  const [index, setIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<number[]>([]);
  const step = tx.steps[index];
  const select = (next: number) => setIndex(accessibilityGuideStep(next));

  return <View testID="blocker-accessibility-guide" style={[styles.guide,
    { borderColor: colors.border, backgroundColor: colors.glass }]}>
    <T size={14} weight="700">{tx.title}</T>
    <T size={11} muted>{tx.shortcut}</T>
    <View style={styles.stepRow}>
      {ACCESSIBILITY_GUIDE_IDS.map((id, number) => <Tap key={id} testID={`accessibility-guide-step-${number + 1}`}
        onPress={() => select(number)} style={[styles.step, { borderColor: number === index ? colors.brandPrimary : colors.border,
          backgroundColor: number === index ? colors.brandPrimary : colors.surface }]}
        accessibilityRole="button" accessibilityLabel={`${tx.step} ${number + 1}: ${tx.steps[number].title}`}
        accessibilityState={{ selected: index === number }}>
        <T size={12} weight="700" color={index === number ? colors.onBrandPrimary : colors.onSurface}>{number + 1}</T>
      </Tap>)}
    </View>
    <T testID="accessibility-guide-step-title" size={13} weight="700" accessibilityRole="header"
      accessibilityLiveRegion="polite">{tx.step} {index + 1}/5 · {step.title}</T>
    <View style={styles.imageFrame}>
      {failedImages.includes(index) ? <View testID="accessibility-guide-image-error" style={styles.imageError}>
        <Icon name="image-outline" color={colors.muted} /><T size={12} muted style={{ textAlign: 'center' }}>{tx.failedImage}</T>
      </View> : <Image key={index} testID={`accessibility-guide-image-${index + 1}`} source={SCREENS[index]}
        style={styles.image} resizeMode="contain" accessible accessibilityIgnoresInvertColors
        accessibilityLabel={`${step.title}. ${step.instruction} ${tx.imageHint}`}
        onError={() => setFailedImages(previous => previous.includes(index) ? previous : [...previous, index])} />}
    </View>
    <T size={10} weight="600" color={colors.onBrandSecondary}>{tx.illustration}</T>
    <T testID="accessibility-guide-instruction" size={12}>{step.instruction}</T>
    <View style={styles.navigation}>
      <Tap testID="accessibility-guide-previous" disabled={index === 0} onPress={() => select(index - 1)}
        style={[styles.navButton, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Icon name={I18nManager.isRTL ? 'chevron-forward' : 'chevron-back'} size={16} />
        <T size={11} weight="600" style={styles.navLabel}>{tx.previous}</T>
      </Tap>
      <Tap testID="accessibility-guide-next" disabled={index === SCREENS.length - 1} onPress={() => select(index + 1)}
        style={[styles.navButton, { backgroundColor: colors.brandSecondary, borderColor: colors.border }]}>
        <T size={11} weight="600" color={colors.onBrandSecondary} style={styles.navLabel}>{tx.next}</T>
        <Icon name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'} size={16} color={colors.onBrandSecondary} />
      </Tap>
    </View>
    {index === SCREENS.length - 1 && <T size={11} color={colors.onBrandSecondary}>{tx.returnHint}</T>}
    <T size={10} muted>{tx.disclaimer}</T>
  </View>;
}

const styles = StyleSheet.create({
  guide: { padding: 12, gap: 10, borderWidth: 1, borderRadius: 20 },
  stepRow: { flexDirection: 'row', gap: 4 },
  step: { flex: 1, minWidth: 0, minHeight: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  imageFrame: { height: 304, borderRadius: 14, overflow: 'hidden', backgroundColor: '#F7F8FA' },
  image: { width: '100%', height: '100%' },
  imageError: { flex: 1, padding: 16, gap: 10, alignItems: 'center', justifyContent: 'center' },
  navigation: { flexDirection: 'row', gap: 8 },
  navButton: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 8, paddingVertical: 8,
    borderRadius: 13, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  navLabel: { flexShrink: 1, textAlign: 'center' },
});
