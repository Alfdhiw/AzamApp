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

export type NativeDzikirAlarm = {
  id: string;
  label: string;
  time: string;
  repeat: 'once' | 'daily' | 'weekly';
  date?: string | null;
  weekdays: number[];
  phrase: string;
  snoozeMinutes: number;
  audioUri?: string;
};

type NativeBlocker = {
  validateProEntitlement(proof: string, userId: string): Promise<{ active: boolean; expiresAt: number }>;
  configure(config: BlockerConfig): Promise<void>;
  getStatus(): Promise<{ supported: boolean; enabled: boolean; serviceEnabled: boolean }>;
  openAccessibilitySettings(): Promise<void>;
  completeCheckin(checkinId: string, completed: boolean, returnToTarget: boolean): Promise<void>;
  consumeCheckinToken(checkinId: string, token: string): Promise<boolean>;
  clearConfig(): Promise<void>;
  previewAdhan(): Promise<void>;
  stopAdhanPreview(): Promise<void>;
  pauseAdhanPreview(): Promise<void>;
  resumeAdhanPreview(): Promise<void>;
  getAdhanPreviewStatus(): Promise<{ active: boolean; playing: boolean; paused: boolean }>;
  speakDzikir(text: string): Promise<void>;
  stopDzikir(): Promise<void>;
  getDzikirSpeechStatus(): Promise<{ active: boolean; speaking: boolean }>;
  getAlarmTimingStatus(): Promise<{ supported: boolean; exactGranted: boolean; usingExact: boolean }>;
  openExactAlarmSettings(): Promise<void>;
  configureDzikirAlarms(payload: string): Promise<void>;
  scheduleDzikirSnooze(alarmId: string, label: string, phrase: string, audioUri: string, seconds: number): Promise<void>;
  stopDzikirAlarm(): Promise<void>;
  clearDzikirAlarms(): Promise<void>;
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
  async validateProEntitlement(proof: string, userId: string) {
    const native = nativeModule();
    if (!native || typeof native.validateProEntitlement !== 'function') return { active: false, expiresAt: 0 };
    return native.validateProEntitlement(proof, userId);
  },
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
  async completeCheckin(checkinId: string, completed: boolean, returnToTarget = false) {
    await nativeModule()?.completeCheckin(checkinId, completed, returnToTarget);
  },
  async consumeCheckinToken(checkinId: string, token: string) {
    return (await nativeModule()?.consumeCheckinToken(checkinId, token)) === true;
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
  async pauseAdhanPreview() {
    await nativeModule()?.pauseAdhanPreview();
  },
  async resumeAdhanPreview() {
    await nativeModule()?.resumeAdhanPreview();
  },
  async getAdhanPreviewStatus() {
    return (await nativeModule()?.getAdhanPreviewStatus()) || { active: false, playing: false, paused: false };
  },
  async speakDzikir(text: string) {
    const native = nativeModule();
    if (!native) return false;
    await native.speakDzikir(text);
    return true;
  },
  async stopDzikir() {
    const native = nativeModule();
    if (!native) return false;
    await native.stopDzikir();
    return true;
  },
  async getDzikirSpeechStatus() {
    const native = nativeModule();
    if (!native || typeof native.getDzikirSpeechStatus !== 'function') return { active: false, speaking: false };
    return native.getDzikirSpeechStatus();
  },
  async getAlarmTimingStatus() {
    const native = nativeModule();
    if (!native || typeof native.getAlarmTimingStatus !== 'function') return { supported: false, exactGranted: false, usingExact: false };
    return native.getAlarmTimingStatus();
  },
  async openExactAlarmSettings() {
    await nativeModule()?.openExactAlarmSettings();
  },
  async configureDzikirAlarms(alarms: NativeDzikirAlarm[], proExpiresAt: number | null = null, userId = '', proProof = '') {
    const native = nativeModule();
    if (!native || typeof native.configureDzikirAlarms !== 'function') return false;
    const verified = !alarms.length || (await this.validateProEntitlement(proProof, userId)).active;
    await native.configureDzikirAlarms(JSON.stringify({ enabled: verified && alarms.length > 0, proExpiresAt: proExpiresAt || 0, userId, proProof, alarms: verified ? alarms : [] }));
    return verified;
  },
  async scheduleDzikirSnooze(alarmId: string, label: string, phrase: string, audioUri: string, seconds: number) {
    const native = nativeModule();
    if (!native || typeof native.scheduleDzikirSnooze !== 'function') return false;
    await native.scheduleDzikirSnooze(alarmId, label, phrase, audioUri || '', seconds);
    return true;
  },
  async stopDzikirAlarm() {
    const native = nativeModule();
    if (!native || typeof native.stopDzikirAlarm !== 'function') return false;
    await native.stopDzikirAlarm();
    return true;
  },
  async clearDzikirAlarms() {
    const native = nativeModule();
    if (!native || typeof native.clearDzikirAlarms !== 'function') return false;
    await native.clearDzikirAlarms();
    return true;
  },
};

export const isNativeBlockerModuleAvailable = () => !!nativeModule();
