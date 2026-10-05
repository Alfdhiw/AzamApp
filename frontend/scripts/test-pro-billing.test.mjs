// Pure regression checks with mocked bridges/network. No checkout or real accounts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync, sign, webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function loadTs(relative, mocks = {}) {
  const file = path.join(root, relative);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} };
  const requireMock = name => {
    if (name in mocks) return mocks[name];
    if (name === 'react') return {};
    if (name.startsWith('.')) return loadTs(path.relative(root, path.resolve(path.dirname(file), `${name}.ts`)), mocks);
    throw new Error(`Unmocked dependency: ${name}`);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(requireMock, module, module.exports);
  return module.exports;
}
const pro = loadTs('src/pro.ts');
const future = new Date(Date.now() + 86400000).toISOString();
const value = { active: true, source: 'google_play', phase: 'paid', plan: 'monthly', expires_at: future };

test('a settings boolean or trial date does not grant Pro', () => {
  assert.equal(pro.hasPro({ pro_preview: true, pro_trial_started: new Date().toISOString() }), false);
});
test('paid access outlives the old three-day trial', () => {
  const settings = { pro_trial_started: '2020-01-01T00:00:00Z', pro_entitlement: value };
  assert.equal(pro.hasPro(settings), true);
  assert.equal(pro.trialInfo(settings).active, false);
});
test('expired, inactive or invalid grants are rejected', () => {
  for (const patch of [{ active: false }, { expires_at: 'bad' }, { expires_at: '2020-01-01' }]) {
    assert.equal(pro.hasPro({ pro_entitlement: { ...value, ...patch } }), false);
  }
});
test('account cache keys obey SecureStore rules without collisions', () => {
  const keys = ['alice', 'bob', 'alice:/_20', 'أحمد'].map(pro.proUserKey);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.every(key => /^[a-zA-Z0-9._-]+$/.test(key)));
});

const billing = loadTs('src/billing.ts', {
  'react-native': {}, './api': {}, './utils/storage': {}, '../modules/azam-billing/src': {},
});
const base = { productId: 'azam_pro', basePlanId: 'monthly', offerId: null, offerToken: 'base', trialDays: 0 };
const trial = { ...base, offerId: 'trial-monthly-3d', offerToken: 'trial', trialDays: 3 };
test('trial offer requires backend eligibility AND an eligible Play offer', () => {
  assert.equal(billing.selectBillingOffer([base, trial], 'monthly', true), trial);
  assert.equal(billing.selectBillingOffer([base, trial], 'monthly', false), base);
  assert.equal(billing.selectBillingOffer([trial], 'monthly', false), null);
});
test('missing trial falls back only to the base plan', () => {
  assert.equal(billing.selectBillingOffer([base], 'monthly', true), base);
  assert.equal(billing.selectBillingOffer([{ ...trial, trialDays: 7 }, base], 'monthly', true), base);
  assert.equal(billing.selectBillingOffer([{ ...base, productId: 'other' }], 'monthly', true), null);
  assert.equal(billing.selectBillingOffer([base, trial], 'annual', true), null);
});

const cache = new Map();
let unauthorized = 0;
const api = loadTs('src/api.ts', {
  'expo-constants': { expoConfig: { extra: { backendUrl: 'https://mock.test' } } },
  '@/src/utils/storage': { storage: {
    setItem: async (key, val) => { cache.set(key, val); },
    getItem: async (key, fallback) => cache.has(key) ? cache.get(key) : fallback,
    secureRemove: async () => {},
  } },
});
api.onUnauthorized(() => unauthorized++);
const response = (status, data) => ({ ok: status < 400, status,
  headers: { get: () => 'application/json' }, json: async () => data });
test('Pro verification never falls back to the generic API cache', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => response(200, { active: true });
    await api.api('/pro/status');
    globalThis.fetch = async () => response(503, { detail: 'Unavailable' });
    assert.deepEqual(await api.api('/pro/status'), { active: true });
    await assert.rejects(api.api('/pro/status', undefined, 'GET', 1000, { fresh: true }));
  } finally { globalThis.fetch = original; }
});
test('a stale 401 cannot log out the newly signed-in account', async () => {
  const original = globalThis.fetch;
  try {
    api.setToken('old-account');
    globalThis.fetch = async () => { api.setToken('new-account'); return response(401, { detail: 'Old token expired' }); };
    await assert.rejects(api.api('/pro/status', undefined, 'GET', 1000, { fresh: true }));
    assert.equal(unauthorized, 0);
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer new-account');
      return response(200, { active: false });
    };
    await api.api('/pro/status', undefined, 'GET', 1000, { fresh: true });
  } finally { globalThis.fetch = original; }
});

const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' });
function proof(overrides = {}, key = pair.privateKey) {
  const exp = Math.floor(Date.parse(future) / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'alice', aud: 'com.emergent.qurandaily.fst79v',
    iss: 'azam-pro', iat: Math.floor(Date.now() / 1000), exp, ...overrides })).toString('base64url');
  const message = `${header}.${payload}`;
  return `${message}.${sign('RSA-SHA256', Buffer.from(message), key).toString('base64url')}`;
}
const webAccess = loadTs('src/pro-access.ts', {
  'react-native': { Platform: { OS: 'web' } },
  'expo-constants': { expoConfig: { extra: { proOfflinePublicKey: publicKey } } },
  './api': {}, './utils/storage': {}, '../modules/azam-blocker/src': {},
});
test('offline web access checks the RS256 signature, account and exact expiry', async () => {
  if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
  const signed = { ...value, offline_proof: proof() };
  assert.equal(await webAccess.verifyOfflineProof(signed, 'alice'), true);
  assert.equal(await webAccess.verifyOfflineProof(signed, 'bob'), false);
  assert.equal(await webAccess.verifyOfflineProof({ ...signed, expires_at: new Date(Date.now() + 8 * 86400000).toISOString() }, 'alice'), false);
  const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  assert.equal(await webAccess.verifyOfflineProof({ ...signed, offline_proof: proof({}, otherKey) }, 'alice'), false);
});
test('offline web access rejects wrong issuer, audience, expired or unsigned proofs', async () => {
  for (const overrides of [{ iss: 'attacker' }, { aud: 'other.package' }, { exp: 1 }, { iat: Math.floor(Date.now() / 1000) + 3600 }]) {
    assert.equal(await webAccess.verifyOfflineProof({ ...value, offline_proof: proof(overrides) }, 'alice'), false);
  }
  assert.equal(await webAccess.verifyOfflineProof(value, 'alice'), false);
});

const notificationCache = new Map();
const scheduled = [];
const cancelled = [];
const localStorage = {
  getItem: async (key, fallback) => notificationCache.get(key) ?? fallback,
  setItem: async (key, val) => { notificationCache.set(key, val); },
  removeItem: async key => { notificationCache.delete(key); },
};
const notifications = {
  getPermissionsAsync: async () => ({ granted: true }),
  setNotificationChannelAsync: async () => {}, deleteNotificationChannelAsync: async () => {},
  setNotificationCategoryAsync: async () => {}, getPresentedNotificationsAsync: async () => [],
  cancelScheduledNotificationAsync: async id => { cancelled.push(id); },
  scheduleNotificationAsync: async entry => { scheduled.push(entry); return `id-${scheduled.length}`; },
  SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily', WEEKLY: 'weekly', TIME_INTERVAL: 'interval' },
  AndroidImportance: { MAX: 5 }, AndroidNotificationVisibility: { PUBLIC: 1 }, AndroidNotificationPriority: { MAX: 2 },
};
const alarmApi = loadTs('src/alarms.ts', {
  'react-native': { Platform: { OS: 'android' } }, './utils/storage': { storage: localStorage },
  'expo-notifications': notifications,
});
const alarm = { id: 'daily', label: 'Dzikir', time: '04:30', repeat: 'daily', weekdays: [],
  enabled: true, phrase: 'Alhamdulillah', snooze_minutes: 5 };
test('fallback alarms use finite dates, never an indefinite repeat beyond Pro expiry', async () => {
  const expiry = Date.now() + 2 * 86400000;
  scheduled.length = 0;
  await alarmApi.syncAlarmNotifications('alice', [alarm], { expiresAt: expiry });
  assert.equal(scheduled.length, 2);
  assert.ok(scheduled.every(entry => entry.trigger.type === 'date' && entry.trigger.date.getTime() < expiry));
});
test('expired entitlement schedules no alarm or snooze', async () => {
  scheduled.length = 0;
  await alarmApi.syncAlarmNotifications('alice', [alarm], { expiresAt: Date.now() - 1 });
  assert.equal(scheduled.length, 0);
  assert.equal(await alarmApi.scheduleSnooze('alice', alarm, Date.now() + 60000), false);
});
test('once alarm beyond the verified period is not scheduled', async () => {
  scheduled.length = 0;
  await alarmApi.syncAlarmNotifications('alice', [{ ...alarm, repeat: 'once', date: '2099-01-01' }], { expiresAt: Date.now() + 86400000 });
  assert.equal(scheduled.length, 0);
});
test('canceling one user alarm map does not cancel another user', async () => {
  cancelled.length = 0;
  notificationCache.set('alarm-notification-map:alice', { daily: ['alice-alarm'] });
  notificationCache.set('alarm-notification-map:bob', { daily: ['bob-alarm'] });
  await alarmApi.cancelAlarmNotifications('alice');
  assert.deepEqual(cancelled, ['alice-alarm']);
  assert.ok(notificationCache.has('alarm-notification-map:bob'));
});
test('sunnah logout cleanup is per account and also migrates the legacy map', async () => {
  const sunnah = loadTs('src/sunnah-notifications.ts', {
    'react-native': { Platform: { OS: 'android' } }, './utils/storage': { storage: localStorage },
  });
  cancelled.length = 0;
  notificationCache.set(sunnah.sunnahNotificationKey('alice'), ['alice-sunnah']);
  notificationCache.set(sunnah.sunnahNotificationKey('bob'), ['bob-sunnah']);
  notificationCache.set('sunnah-notification-ids', ['legacy-sunnah']);
  await sunnah.cancelSunnahNotifications('alice', notifications);
  assert.deepEqual(cancelled, ['alice-sunnah', 'legacy-sunnah']);
  assert.ok(notificationCache.has(sunnah.sunnahNotificationKey('bob')));
});

test('native alarm bridge rejects an unsigned grant without a silent MP3 bypass', async () => {
  let valid = false;
  let configured;
  const bridge = loadTs('modules/azam-blocker/src/index.ts', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-modules-core': { requireNativeModule: () => ({
      validateProEntitlement: async () => ({ active: valid, expiresAt: Date.parse(future) }),
      configureDzikirAlarms: async payload => { configured = JSON.parse(payload); },
    }) },
  });
  assert.equal(await bridge.blocker.configureDzikirAlarms([alarm], Date.parse(future), 'alice', 'invalid'), false);
  assert.equal(configured.enabled, false);
  assert.deepEqual(configured.alarms, []);
  valid = true;
  assert.equal(await bridge.blocker.configureDzikirAlarms([alarm], Date.parse(future), 'alice', 'signed'), true);
  assert.equal(configured.enabled, true);
});
test('old native builds without proof validation cannot schedule paid alarms', async () => {
  let configured;
  const bridge = loadTs('modules/azam-blocker/src/index.ts', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-modules-core': { requireNativeModule: () => ({
      configureDzikirAlarms: async payload => { configured = JSON.parse(payload); },
    }) },
  });
  assert.equal(await bridge.blocker.configureDzikirAlarms([alarm], Date.parse(future), 'alice', 'signed'), false);
  assert.equal(configured.enabled, false);
  assert.equal(await bridge.blocker.configureDzikirAlarms([], null), true);
});
