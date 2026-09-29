import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useApp } from '@/src/AppContext';

type SearchValue = string | string[] | undefined;

function firstValue(value: SearchValue): string {
  return Array.isArray(value) ? value[0] || '' : value || '';
}

/**
 * Native AccessibilityService opens `azam://blocker?...` after the hold action.
 * Expo Router resolves that URL as `/blocker`, so this route hands the payload
 * to the existing in-app PrayerLock modal and returns to the main screen.
 */
export default function BlockerRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: SearchValue; prayer?: SearchValue; targetPackage?: SearchValue }>();
  const { user, settings, setModal } = useApp();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current || !user || !settings) return;

    const date = firstValue(params.date);
    if (!date) {
      handled.current = true;
      router.replace('/');
      return;
    }

    handled.current = true;
    setModal({
      type: 'blocker',
      nativeBlocker: true,
      date,
      prayer: firstValue(params.prayer) || 'Magrib',
      targetPackage: firstValue(params.targetPackage),
    });
    router.replace('/');
  }, [params.date, params.prayer, params.targetPackage, router, setModal, user, settings]);

  return (
    <View style={styles.root}>
      <ActivityIndicator color="#F5C042" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#091F32',
  },
});
