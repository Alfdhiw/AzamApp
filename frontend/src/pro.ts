/** Shared entitlement rules. A settings toggle never grants paid access. */
export const TRIAL_DAYS = 3;
// Expo SecureStore rejects ':' and '/'. Fixed-width encoding avoids collisions
// and isolates signed grants / pending purchase tokens between accounts.
export const proUserKey = (userId: string) => userId.split('').map(char => char.charCodeAt(0).toString(16).padStart(4, '0')).join('');
export type ProEntitlement = {
  active: boolean;
  source: 'none' | 'legacy_trial' | 'google_play';
  phase: 'trial' | 'paid' | 'grace';
  plan: 'monthly' | 'annual' | null;
  expires_at: string | null;
  auto_renew: boolean;
  verified_at: string | null;
  server_time: string;
  state: string;
  offline_proof: string | null;
  billing_enabled?: boolean;
  trial_eligible?: boolean;
};
export const NO_PRO: ProEntitlement = {
  active: false, source: 'none', phase: 'paid', plan: null, expires_at: null,
  auto_renew: false, verified_at: null, server_time: '', state: 'none', offline_proof: null,
};
export function hasPro(settings: any, now = Date.now()) {
  const value: ProEntitlement | undefined = settings?.pro_entitlement;
  const expiry = value?.expires_at ? Date.parse(value.expires_at) : NaN;
  return !!value?.active && Number.isFinite(expiry) && expiry > now;
}
export type TrialInfo = { used: boolean; active: boolean; expired: boolean; daysLeft: number };
export function trialInfo(settings: any, now = Date.now()): TrialInfo {
  const value: ProEntitlement | undefined = settings?.pro_entitlement;
  const started = settings?.pro_trial_started ? Date.parse(settings.pro_trial_started) : NaN;
  const trialExpiry = value?.phase === 'trial' && value.expires_at ? Date.parse(value.expires_at)
    : Number.isFinite(started) ? started + TRIAL_DAYS * 86400000 : NaN;
  const used = Number.isFinite(trialExpiry);
  return { used, active: value?.phase === 'trial' && hasPro(settings, now),
    expired: used && trialExpiry <= now, daysLeft: used ? Math.max(0, Math.ceil((trialExpiry - now) / 86400000)) : TRIAL_DAYS };
}
