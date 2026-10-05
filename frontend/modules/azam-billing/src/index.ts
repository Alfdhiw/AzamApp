import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type BillingPlan = 'monthly' | 'annual';
export type BillingOffer = {
  productId: string; basePlanId: BillingPlan; offerId: string | null; offerToken: string;
  price: string; priceMicros: number; currency: string; period: string; trialDays: number;
};
export type BillingPurchase = {
  purchaseToken: string; products: string[]; state: 'purchased' | 'pending' | 'unspecified';
  accountId: string | null;
};
export type BillingEvent = { code: number; purchases: BillingPurchase[] };
type NativeBilling = {
  getProducts(): Promise<BillingOffer[]>;
  getPurchases(): Promise<BillingPurchase[]>;
  purchase(offerToken: string, accountId: string, oldToken: string | null): Promise<{ code: number }>;
  addListener(name: 'purchasesUpdated', listener: (event: BillingEvent) => void): { remove(): void };
};
function optionalBilling() {
  if (Platform.OS !== 'android') return null;
  try { return requireOptionalNativeModule<NativeBilling>('AzamBilling'); }
  catch { return null; }
}
const native = optionalBilling();
export const playBilling = {
  supported: !!native,
  getProducts: async () => native ? native.getProducts() : [],
  getPurchases: async () => native ? native.getPurchases() : [],
  purchase: async (offer: BillingOffer, accountId: string, oldToken: string | null = null) => {
    if (!native) throw new Error('Pembayaran membutuhkan APK Android dari Google Play.');
    return native.purchase(offer.offerToken, accountId, oldToken);
  },
  subscribe: (listener: (event: BillingEvent) => void) => native?.addListener('purchasesUpdated', listener) || { remove() {} },
};
