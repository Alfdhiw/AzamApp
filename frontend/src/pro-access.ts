import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { api } from './api';
import { storage } from './utils/storage';
import { blocker } from '../modules/azam-blocker/src';
import { NO_PRO, proUserKey, type ProEntitlement } from './pro';

type Cache = { userId: string; entitlement: ProEntitlement; observedWall: number };
const key = (userId: string) => `pro-entitlement-${proUserKey(userId)}`;
const CLOCK_TOLERANCE = 120000;
let lastWall = Date.now();
let clockInvalid = false;

function clockSafe() {
  const wall = Date.now();
  if (wall < lastWall - CLOCK_TOLERANCE) clockInvalid = true;
  lastWall = Math.max(lastWall, wall);
  return !clockInvalid;
}

/** Web checks the same RS256 proof as Android; no decoded-JWT-only grant. */
export async function verifyOfflineProof(value: ProEntitlement, userId: string) {
  if (!value.active || !value.offline_proof || !clockSafe()) return false;
  if (Platform.OS === 'android') {
    try {
      const verified = await blocker.validateProEntitlement(value.offline_proof, userId);
      return verified.active && verified.expiresAt === Math.floor(Date.parse(value.expires_at || '') / 1000) * 1000;
    }
    catch { return false; }
  }
  if (Platform.OS !== 'web' || !globalThis.crypto?.subtle) return false;
  try {
    const pem = String(Constants.expoConfig?.extra?.proOfflinePublicKey || '').replace(/\\n/g, '\n');
    const bytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    const publicKey = await crypto.subtle.importKey('spki', bytes(pem.replace(/-----[^-]+-----|\s/g, '')),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const [header, payload, signature, extra] = value.offline_proof.split('.');
    if (!header || !payload || !signature || extra) return false;
    const claims = JSON.parse(new TextDecoder().decode(bytes(payload)));
    const algorithm = JSON.parse(new TextDecoder().decode(bytes(header)));
    if (algorithm.alg !== 'RS256' || claims.sub !== userId || claims.aud !== 'com.emergent.qurandaily.fst79v'
      || claims.iss !== 'azam-pro' || claims.exp * 1000 <= Date.now()
      || !Number.isFinite(claims.iat) || claims.iat <= 0 || claims.iat * 1000 > Date.now() + CLOCK_TOLERANCE
      || claims.exp * 1000 !== Math.floor(Date.parse(value.expires_at || '') / 1000) * 1000) return false;
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, bytes(signature), new TextEncoder().encode(`${header}.${payload}`));
  } catch { return false; }
}

export async function clearProAccess(userId?: string) {
  if (userId) await storage.secureRemove(key(userId));
}

export function useProAccess(user: { user_id: string } | null) {
  const [entitlement, setEntitlement] = useState<ProEntitlement>(NO_PRO);
  const [loaded, setLoaded] = useState(false);
  const [entitlementOwner, setEntitlementOwner] = useState<string | undefined>();
  const owner = useRef(user?.user_id);
  useLayoutEffect(() => { owner.current = user?.user_id; }, [user?.user_id]);
  const flight = useRef<{ userId: string; promise: Promise<ProEntitlement> } | null>(null);
  const latest = useRef<{ userId: string; serverTime: number } | null>(null);
  const accept = useCallback(async (value: ProEntitlement, userId: string) => {
    if (owner.current !== userId) return value;
    const serverTime = Date.parse(value.server_time || '');
    if (!Number.isFinite(serverTime)) throw new Error('Status Pro belum dapat diverifikasi.');
    if (latest.current?.userId === userId && serverTime < latest.current.serverTime) return value;
    latest.current = { userId, serverTime };
    clockInvalid = false; lastWall = Date.now();
    setEntitlementOwner(userId); setEntitlement(value); setLoaded(true);
    // Only signed grants are persisted for offline use. An unsigned legacy trial
    // can still be displayed online before the signing key is configured.
    if (!value.active || await verifyOfflineProof(value, userId)) {
      if (owner.current === userId && latest.current?.serverTime === serverTime) await storage.secureSet(key(userId), { userId, entitlement: value, observedWall: Date.now() } as any);
    } else if (owner.current === userId && latest.current?.serverTime === serverTime) await storage.secureRemove(key(userId));
    return value;
  }, []);
  const refresh = useCallback(async () => {
    const userId = user?.user_id;
    if (!userId) return NO_PRO;
    if (flight.current?.userId === userId) return flight.current.promise;
    const promise = api<ProEntitlement>('/pro/status', undefined, 'GET', 10000, { fresh: true }).then(value => accept(value, userId));
    flight.current = { userId, promise };
    try { return await promise; } finally { if (flight.current?.promise === promise) flight.current = null; }
  }, [accept, user?.user_id]);
  useEffect(() => {
    const userId = user?.user_id;
    let disposed = false;
    if (!userId) return;
    const restore = async () => {
      const cached = await storage.secureGet<any>(key(userId), null) as Cache | null;
      if (cached?.userId === userId) {
        if (Date.now() < cached.observedWall - CLOCK_TOLERANCE) clockInvalid = true;
        if (await verifyOfflineProof(cached.entitlement, userId) && !disposed && owner.current === userId) { setEntitlementOwner(userId); setEntitlement(cached.entitlement); }
      }
      if (disposed) return;
      try { await refresh(); } catch { /* No network grant/extension on cached API fallback. */ }
      if (!disposed) { setEntitlementOwner(userId); setLoaded(true); }
    };
    void restore();
    const tick = setInterval(() => {
      const validClock = clockSafe();
      setEntitlement(current => current.active && (!validClock || Date.parse(current.expires_at || '') <= Date.now()) ? { ...current, active: false } : current);
    }, 1000);
    const run = () => { if (!disposed) void refresh().catch(() => {}); };
    const interval = setInterval(run, 5 * 60000);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') run(); });
    if (Platform.OS === 'web') window.addEventListener('online', run);
    return () => { disposed = true; clearInterval(tick); clearInterval(interval); sub.remove(); if (Platform.OS === 'web') window.removeEventListener('online', run); };
  }, [refresh, user?.user_id]);
  return { entitlement: entitlementOwner === user?.user_id ? entitlement : NO_PRO,
    loaded: entitlementOwner === user?.user_id && loaded, refresh, accept };
}
