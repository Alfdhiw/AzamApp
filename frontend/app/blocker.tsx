import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useApp } from '@/src/AppContext';
import { consumeNativeCheckinToken } from '@/src/blocker';

type SearchValue = string | string[] | undefined;

function firstValue(value: SearchValue): string {
  return Array.isArray(value) ? value[0] || '' : value || '';
}

/**
 * Native AccessibilityService opens `azam://blocker?...` after the hold action.
 * Expo Router resolves that URL as `/blocker`. The native screen already
 * performed the five-second confirmation, so this route records that check-in
 * silently instead of showing a second PrayerLock overlay.
 */
export default function BlockerRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: SearchValue; prayer?: SearchValue; token?: SearchValue }>();
  const { user, settings, checkin } = useApp();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current || !user || !settings) return;

    const date = firstValue(params.date);
    const prayer = firstValue(params.prayer) || 'Magrib';
    const token = firstValue(params.token);
    if (!date || !token) {
      handled.current = true;
      router.replace('/');
      return;
    }

    handled.current = true;
    router.replace('/');
    void consumeNativeCheckinToken(date, prayer, token).then(authorized => {
      if (authorized) void checkin(prayer, date, { completed: true, showSuccess: false, returnToTarget: true });
    });
  }, [checkin, params.date, params.prayer, params.token, router, user, settings]);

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
