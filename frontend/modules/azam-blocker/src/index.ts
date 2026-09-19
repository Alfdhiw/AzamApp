import { Platform } from 'react-native';
import { requireNativeModule } from 'expo-modules-core';

export type BlockerScheduleEntry = {
  id: string;
  date: string;
  prayer: string;
  time: string;
};

export type BlockerConfig = {
  enabled: boolean;
  adhanSound: boolean;
  backendUrl: string;
  timezone: string;
  latitude?: number;
  longitude?: number;
  blockedPackages: string[];
  blockedPrayers: string[];
  reminderMinutes: number;
  schedule: BlockerScheduleEntry[];
  completedCheckins: string[];
};

type NativeBlocker = {
  configure(config: BlockerConfig): Promise<void>;
  getStatus(): Promise<{ supported: boolean; enabled: boolean; serviceEnabled: boolean }>;
  openAccessibilitySettings(): Promise<void>;
  completeCheckin(checkinId: string, completed: boolean): Promise<void>;
  clearConfig(): Promise<void>;
  previewAdhan(): Promise<void>;
  stopAdhanPreview(): Promise<void>;
};

let cachedNative: NativeBlocker | null | undefined;
function nativeModule() {
  if (Platform.OS === 'web') return null;
  if (cachedNative !== undefined) return cachedNative;
  try {
    cachedNative = requireNativeModule<NativeBlocker>('AzamBlocker');
  } catch {
    // Expo Go and web do not contain the local native module.
    cachedNative = null;
  }
  return cachedNative;
}

export const blocker = {
  async configure(config: BlockerConfig) {
    await nativeModule()?.configure(config);
  },
  async getStatus() {
    const native = nativeModule();
    if (!native) return { supported: false, enabled: false, serviceEnabled: false };
    return native.getStatus();
  },
  async openAccessibilitySettings() {
    await nativeModule()?.openAccessibilitySettings();
  },
  async completeCheckin(checkinId: string, completed: boolean) {
    await nativeModule()?.completeCheckin(checkinId, completed);
  },
  async clearConfig() {
    await nativeModule()?.clearConfig();
  },
  async previewAdhan() {
    await nativeModule()?.previewAdhan();
  },
  async stopAdhanPreview() {
    await nativeModule()?.stopAdhanPreview();
  },
};

export const isNativeBlockerModuleAvailable = () => !!nativeModule();
