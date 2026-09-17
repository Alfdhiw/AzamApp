import { api } from './api';
import { applyPendingQuranBookmarkMutations, enqueueOfflineMutation, readOfflineMutations, syncOfflineMutations } from './offline-mutations';
import { storage } from './utils/storage';

export type QuranBookmark = { surah: number; verse: number; created_at?: string };
export type QuranDownloadStatus = 'downloading' | 'saved' | 'failed';
export type QuranDownload = { number: number; name: string; arabicName?: string; verses: number; downloadedAt: string; status: QuranDownloadStatus; error?: string };

const bookmarksKey = (userId: string) => `quran-bookmarks:${userId}`;
const downloadsKey = (userId: string) => `quran-downloads:${userId}`;
const surahKey = (userId: string, number: number) => `quran-surah:${userId}:${number}`;

export async function readCachedBookmarks(userId: string): Promise<QuranBookmark[]> {
  return ((await storage.getItem<any>(bookmarksKey(userId), [])) as QuranBookmark[] | null) || [];
}

export async function loadBookmarks(userId: string): Promise<QuranBookmark[]> {
  try {
    const value = (await api('/quran/bookmarks')).data as QuranBookmark[];
    const pending = await readOfflineMutations(userId);
    const merged = applyPendingQuranBookmarkMutations(value, pending);
    await storage.setItem(bookmarksKey(userId), merged as any);
    return merged;
  } catch {
    const cached = await readCachedBookmarks(userId);
    const pending = await readOfflineMutations(userId);
    return applyPendingQuranBookmarkMutations(cached, pending);
  }
}

export async function setBookmark(userId: string, bookmark: QuranBookmark, enabled: boolean) {
  const current = await readCachedBookmarks(userId);
  const next = enabled
    ? current.some(item => item.surah === bookmark.surah && item.verse === bookmark.verse)
      ? current
      : [{ ...bookmark, created_at: new Date().toISOString() }, ...current]
    : current.filter(item => !(item.surah === bookmark.surah && item.verse === bookmark.verse));
  if (!await storage.setItem(bookmarksKey(userId), next as any)) throw new Error('Bookmark belum dapat disimpan di perangkat.');
  await enqueueOfflineMutation(userId, {
    type: 'quran-bookmark',
    key: `${bookmark.surah}:${bookmark.verse}`,
    method: enabled ? 'PUT' : 'DELETE',
    path: enabled ? '/quran/bookmarks' : `/quran/bookmarks/${bookmark.surah}/${bookmark.verse}`,
    body: bookmark,
  });
  void syncOfflineMutations(userId).catch(() => {});
  return next;
}

export async function readDownloads(userId: string): Promise<QuranDownload[]> {
  const value = ((await storage.getItem<any>(downloadsKey(userId), [])) as QuranDownload[] | null) || [];
  return value.map(item => item.status === 'downloading'
    ? { ...item, status: 'failed' as const, error: item.error || 'Unduhan sebelumnya terhenti.' }
    : { ...item, status: item.status || 'saved' });
}

export async function getDownloadedSurah(userId: string, number: number) {
  return storage.getItem<any>(surahKey(userId, number), null);
}

export async function downloadSurah(userId: string, number: number): Promise<QuranDownload> {
  const current = await readDownloads(userId);
  const previous = current.find(item => item.number === number);
  const started: QuranDownload = {
    number,
    name: previous?.name || `Surah ${number}`,
    arabicName: previous?.arabicName,
    verses: previous?.verses || 0,
    downloadedAt: previous?.downloadedAt || new Date().toISOString(),
    status: 'downloading',
  };
  await storage.setItem(downloadsKey(userId), [started, ...current.filter(item => item.number !== number)] as any);
  try {
    const payload = (await api(`/quran/${number}`)).data;
    const offlineData = Object.fromEntries(Object.entries(payload).filter(([key]) => key !== 'audioFull'));
    await storage.setItem(surahKey(userId, number), offlineData as any);
    const metadata: QuranDownload = {
      number,
      name: String(payload.namaLatin || `Surah ${number}`),
      arabicName: payload.nama,
      verses: Number(payload.jumlahAyat || payload.ayat?.length || 0),
      downloadedAt: new Date().toISOString(),
      status: 'saved',
    };
    const next = [metadata, ...current.filter(item => item.number !== number)];
    if (!await storage.setItem(downloadsKey(userId), next as any)) throw new Error('Surah belum dapat disimpan di perangkat.');
    return metadata;
  } catch (error: any) {
    const failed: QuranDownload = { ...started, status: 'failed', error: String(error?.message || 'Unduhan gagal.') };
    await storage.setItem(downloadsKey(userId), [failed, ...current.filter(item => item.number !== number)] as any);
    throw error;
  }
}

export async function removeDownloadedSurah(userId: string, number: number) {
  await storage.removeItem(surahKey(userId, number));
  const current = await readDownloads(userId);
  await storage.setItem(downloadsKey(userId), current.filter(item => item.number !== number) as any);
}
