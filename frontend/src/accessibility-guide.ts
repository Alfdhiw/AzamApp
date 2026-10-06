/** The service label must match Android's strings.xml, not the app's display name. */
export const AZAM_ACCESSIBILITY_LABEL = 'Pemblokir aplikasi Azam';
export const AZAM_ACCESSIBILITY_TOGGLE = `Gunakan ${AZAM_ACCESSIBILITY_LABEL}`;
export const ACCESSIBILITY_GUIDE_IDS = ['settings', 'accessibility', 'downloaded-apps', 'azam-service', 'enable-toggle'] as const;

export function accessibilityGuideStep(index: number) {
  return Number.isFinite(index) ? Math.max(0, Math.min(ACCESSIBILITY_GUIDE_IDS.length - 1, Math.trunc(index))) : 0;
}
