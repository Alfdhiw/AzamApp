import { storage } from './utils/storage';
import { cacheDirectory, copyAsync, deleteAsync, documentDirectory, makeDirectoryAsync } from 'expo-file-system/legacy';

export const MAX_CUSTOM_ALARM_AUDIOS = 5;
export type CustomAlarmAudio = {
  id: string;
  name: string;
  uri: string;
  created_at: string;
  updated_at: string;
};

const libraryKey = (userId: string) => `alarm-custom-audio-library:${userId}`;
const assignmentKey = (userId: string) => `alarm-custom-audio-assignment:${userId}`;
const legacyKey = (userId: string) => `alarm-custom-audio:${userId}`;
type AssignmentMap = Record<string, string>;

// Only newly recorded temporary files may be discarded. Never sweep Audio/ or
// delete a document/library URI on form cancellation (including legacy files).
function isRecordingDraft(uri: string) {
  return !!cacheDirectory && uri.startsWith(`${cacheDirectory}Audio/`) &&
    /^recording-[a-zA-Z0-9-]+\.[a-zA-Z0-9]+$/.test(uri.slice(`${cacheDirectory}Audio/`.length));
}

export async function discardCustomAlarmAudioDraft(uri: string) {
  if (isRecordingDraft(uri)) await deleteLocalAudioFile(uri);
  else if (uri.startsWith('blob:') && typeof URL !== 'undefined') URL.revokeObjectURL(uri);
}

async function persistRecording(userId: string, uri: string) {
  if (!isRecordingDraft(uri)) return uri; // Existing document recordings stay compatible.
  if (!documentDirectory) throw new Error('Penyimpanan rekaman belum tersedia.');
  const directory = `${documentDirectory}alarm-audio/${encodeURIComponent(userId)}/`;
  const target = `${directory}${uri.slice(uri.lastIndexOf('/') + 1)}`;
  await makeDirectoryAsync(directory, { intermediates: true });
  try { await copyAsync({ from: uri, to: target }); }
  catch (error) { await deleteLocalAudioFile(target); throw error; }
  return target;
}

async function writeLibrary(userId: string, audios: CustomAlarmAudio[]) {
  if (!await storage.setItem(libraryKey(userId), audios as any)) {
    throw new Error('Rekaman belum dapat disimpan. Periksa ruang penyimpanan dan coba lagi.');
  }
}

/**
 * Recordings are intentionally local-only. Remove the old physical file only
 * after the metadata has been written successfully, so a failed update does
 * not destroy the recording that is still usable by the alarm.
 */
async function deleteLocalAudioFile(uri: string | null | undefined) {
  if (!uri || /^https?:\/\//i.test(uri)) return;
  await deleteAsync(uri, { idempotent: true }).catch(() => {});
}

async function readLibrary(userId: string): Promise<CustomAlarmAudio[]> {
  const value = await storage.getItem<any>(libraryKey(userId), []);
  return Array.isArray(value) ? value.filter(item => item && typeof item.id === 'string' && typeof item.uri === 'string') as CustomAlarmAudio[] : [];
}

async function readAssignments(userId: string): Promise<AssignmentMap> {
  const value = await storage.getItem<any>(assignmentKey(userId), {});
  return value && typeof value === 'object' && !Array.isArray(value) ? value as AssignmentMap : {};
}

export async function listCustomAlarmAudios(userId: string) {
  return readLibrary(userId);
}

export async function createCustomAlarmAudio(userId: string, name: string, uri: string) {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Beri nama untuk rekaman dzikir.');
  if (!uri) throw new Error('File rekaman tidak ditemukan.');
  const current = await readLibrary(userId);
  if (current.length >= MAX_CUSTOM_ALARM_AUDIOS) throw new Error(`Maksimal ${MAX_CUSTOM_ALARM_AUDIOS} audio custom dapat disimpan.`);
  const now = new Date().toISOString();
  const savedUri = await persistRecording(userId, uri);
  const item: CustomAlarmAudio = { id: `custom_audio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, name: cleanName.slice(0, 60), uri: savedUri, created_at: now, updated_at: now };
  try { await writeLibrary(userId, [...current, item]); }
  catch (error) { if (savedUri !== uri) await deleteLocalAudioFile(savedUri); throw error; }
  return item;
}

export async function updateCustomAlarmAudio(userId: string, id: string, name: string, uri: string) {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Beri nama untuk rekaman dzikir.');
  if (!uri) throw new Error('File rekaman tidak ditemukan.');
  const current = await readLibrary(userId);
  const index = current.findIndex(item => item.id === id);
  if (index < 0) throw new Error('Rekaman custom tidak ditemukan.');
  const previousUri = current[index].uri;
  const savedUri = await persistRecording(userId, uri);
  const item = { ...current[index], name: cleanName.slice(0, 60), uri: savedUri, updated_at: new Date().toISOString() };
  current[index] = item;
  try { await writeLibrary(userId, current); }
  catch (error) { if (savedUri !== uri) await deleteLocalAudioFile(savedUri); throw error; }
  if (previousUri !== savedUri) await deleteLocalAudioFile(previousUri);
  return item;
}

export async function assignCustomAlarmAudio(userId: string, alarmId: string, audioId: string | null) {
  const assignments = await readAssignments(userId);
  if (audioId) assignments[alarmId] = audioId;
  else delete assignments[alarmId];
  await storage.setItem(assignmentKey(userId), assignments as any);
}

export async function getCustomAlarmAudioForAlarm(userId: string, alarmId: string): Promise<CustomAlarmAudio | null> {
  const assignments = await readAssignments(userId);
  const audioId = assignments[alarmId];
  if (audioId) {
    const item = (await readLibrary(userId)).find(audio => audio.id === audioId);
    if (item) return item;
  }
  // Keep recordings created by the first local-only implementation playable.
  const legacy = await storage.getItem<any>(legacyKey(userId), {});
  const legacyUri = legacy && typeof legacy === 'object' ? legacy[alarmId] : null;
  return typeof legacyUri === 'string' ? { id: `legacy_${alarmId}`, name: 'Rekaman custom', uri: legacyUri, created_at: '', updated_at: '' } : null;
}

export async function deleteCustomAlarmAudio(userId: string, id: string) {
  const current = await readLibrary(userId);
  const removed = current.find(item => item.id === id);
  await storage.setItem(libraryKey(userId), current.filter(item => item.id !== id) as any);
  const assignments = await readAssignments(userId);
  const affectedAlarmIds: string[] = [];
  for (const [alarmId, audioId] of Object.entries(assignments)) if (audioId === id) { affectedAlarmIds.push(alarmId); delete assignments[alarmId]; }
  await storage.setItem(assignmentKey(userId), assignments as any);
  if (affectedAlarmIds.length) {
    const alarmKey = `alarms-cache:${userId}`;
    const cached = await storage.getItem<any>(alarmKey, null);
    if (Array.isArray(cached)) {
      await storage.setItem(alarmKey, cached.map(alarm => affectedAlarmIds.includes(String(alarm?.id)) ? { ...alarm, custom_audio_uri: null } : alarm) as any);
    }
  }
  await deleteLocalAudioFile(removed?.uri);
}

/** Removes an audio assignment when an alarm itself is deleted. The audio remains in the user's library. */
export async function removeCustomAlarmAudio(userId: string, alarmId: string) {
  await assignCustomAlarmAudio(userId, alarmId, null);
  const legacy = await storage.getItem<any>(legacyKey(userId), {});
  if (legacy && typeof legacy === 'object' && alarmId in legacy) {
    const legacyUri = legacy[alarmId];
    delete legacy[alarmId];
    await storage.setItem(legacyKey(userId), legacy as any);
    await deleteLocalAudioFile(typeof legacyUri === 'string' ? legacyUri : null);
  }
}
