import Constants from 'expo-constants';
import { storage } from '@/src/utils/storage';
export const TOKEN_KEY = 'azam-session';
let token = '';
let unauthorized: (() => void) | null = null;
let offlineNamespace = 'public';
export const setToken = (value: string) => { token = value; };
export const onUnauthorized = (fn: () => void) => { unauthorized = fn; };
export const setOfflineUser = (userId?: string | null) => { offlineNamespace = userId ? `user:${userId}` : 'public'; };
const shouldCacheGet = (path: string) => !path.startsWith('/auth/') && !path.startsWith('/files/');
const cacheKey = (path: string) => `azam-api-cache:${offlineNamespace}:${encodeURIComponent(path)}`;
export async function cacheOfflineResponse(path: string, data: unknown) {
  await storage.setItem(cacheKey(path), data as any);
}
export async function api<T = any>(path: string, body?: unknown, method?: string, timeoutMs = 30000, options: { fresh?: boolean } = {}): Promise<T> {
  // Expo web can retain a static manifest between config updates. Prefer the
  // runtime manifest; use the same build-time public variable as a fallback.
  const baseUrl = Constants.expoConfig?.extra?.backendUrl || process.env.EXPO_PUBLIC_BACKEND_URL;
  if (!baseUrl || !/^https?:\/\//.test(baseUrl)) throw new Error('Alamat layanan belum tersedia. Silakan coba kembali.');
  const requestMethod = method || (body ? 'POST' : 'GET');
  const requestToken = token;
  const canUseOfflineCache = !options.fresh && requestMethod === 'GET' && shouldCacheGet(path);
  const storedCacheKey = canUseOfflineCache ? cacheKey(path) : '';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/api${path}`, {
      method: requestMethod, signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(requestToken ? { Authorization: `Bearer ${requestToken}` } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Layanan belum dapat dijangkau. Silakan coba lagi.');
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401 && token === requestToken && !path.startsWith('/auth/session')) {
        token = ''; await storage.secureRemove(TOKEN_KEY); unauthorized?.();
      }
      const requestError: any = new Error(typeof data.detail === 'string' ? data.detail : 'Data belum dapat disimpan. Periksa isian Anda.');
      requestError.status = response.status;
      throw requestError;
    }
    if (canUseOfflineCache) await storage.setItem(storedCacheKey, data as any);
    if (requestMethod === 'PUT' && path === '/settings') await storage.setItem(cacheKey('/settings'), data as any);
    return data;
  } catch (error: any) {
    const status = Number(error?.status || 0);
    if (canUseOfflineCache && (!status || status >= 500)) {
      const cached = await storage.getItem<any>(storedCacheKey, null);
      if (cached !== null) return cached;
    }
    if (error.name === 'AbortError' || error.message === 'Failed to fetch') throw new Error('Koneksi terputus. Silakan coba lagi.');
    throw error;
  } finally { clearTimeout(timeout); }
}
export function dayInZone(zone = 'Asia/Jakarta', value = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
}
const base = () => String(Constants.expoConfig?.extra?.backendUrl || process.env.EXPO_PUBLIC_BACKEND_URL || '').replace(/\/$/, '');
/** Stored photos are private; web <img> cannot send headers so the session rides in the query string. */
export function fileUrl(path?: string | null) {
  return path && token ? `${base()}/api/files/${path}?token=${encodeURIComponent(token)}` : null;
}
export async function uploadPhoto(uri: string, mimeType?: string | null, fileName?: string | null) {
  const serviceUrl = base();
  if (!serviceUrl) throw new Error('Alamat layanan belum tersedia. Silakan coba kembali.');
  if (!token) throw new Error('Silakan hubungkan akun Google terlebih dahulu.');
  const form = new FormData();
  const rawType = (mimeType || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const type = rawType === 'image/jpg' ? 'image/jpeg' : rawType;
  const extension = type === 'image/jpeg' ? 'jpg' : (type.split('/')[1] || 'jpg');
  const name = fileName || `photo.${extension}`;
  if (uri.startsWith('data:') || uri.startsWith('blob:')) form.append('file', await (await fetch(uri)).blob(), name);
  else form.append('file', { uri, type, name } as any);
  const response = await fetch(`${serviceUrl}/api/profile/photo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 402) throw new Error('Kuota penyimpanan foto habis.');
    if (response.status >= 500) throw new Error('Penyimpanan foto sedang tidak tersedia. Coba lagi sebentar.');
    throw new Error(typeof data?.detail === 'string' ? data.detail : 'Foto belum dapat diunggah.');
  }
  if (!data) throw new Error('Respons penyimpanan foto tidak valid. Coba lagi sebentar.');
  return data;
}
