import { Platform } from 'react-native';
import { storage } from './utils/storage';

const LEGACY_KEY = 'sunnah-notification-ids';
export const sunnahNotificationKey = (userId: string) => `${LEGACY_KEY}:${userId}`;
export async function cancelSunnahNotifications(userId: string, notifications?: any) {
  if (Platform.OS === 'web') return;
  const n = notifications || await import('expo-notifications');
  for (const key of [sunnahNotificationKey(userId), LEGACY_KEY]) {
    const ids = await storage.getItem<any>(key, []) as string[];
    for (const id of ids || []) await n.cancelScheduledNotificationAsync(id).catch(() => {});
    await storage.removeItem(key);
  }
}
