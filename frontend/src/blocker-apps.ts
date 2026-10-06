export const BLOCKED_PACKAGE_MAP: Record<string, string[]> = {
  Instagram: ['com.instagram.android'],
  TikTok: ['com.zhiliaoapp.musically', 'com.ss.android.ugc.trill'],
  YouTube: ['com.google.android.youtube'],
  X: ['com.twitter.android'],
  Facebook: ['com.facebook.katana'],
  Chrome: ['com.android.chrome'],
};

export type InstalledBlockerApp = { label: string; packageName: string; icon?: string };
type CustomApp = { name: string; category: string; package?: string };
type AppSettings = { blocked_apps?: string[]; blocked_packages?: string[]; custom_apps?: CustomApp[] };

/** Keep four tiles within the measured grid, including all three gutters. */
export function blockerAppTileWidth(width: number) {
  return width > 30 ? (width - 30) / 4 : undefined;
}

export function normalizeInstalledBlockerApps(value: unknown, ownPackage: string): InstalledBlockerApp[] {
  if (!Array.isArray(value)) throw new Error('Daftar aplikasi belum dapat dibaca.');
  const packages = new Set<string>();
  return value.flatMap(app => {
    const label = typeof app?.label === 'string' ? app.label.trim() : '';
    const packageName = typeof app?.packageName === 'string' ? app.packageName.trim() : '';
    if (!label || !packageName || packageName === ownPackage || packages.has(packageName)) return [];
    packages.add(packageName);
    return [{ label, packageName, icon: typeof app.icon === 'string' ? app.icon : undefined }];
  }).sort((a, b) => a.label.localeCompare(b.label));
}

function builtInName(packageName: string) {
  return Object.keys(BLOCKED_PACKAGE_MAP).find(name => BLOCKED_PACKAGE_MAP[name].includes(packageName));
}

export function isInstalledBlockerAppSelected(settings: AppSettings, app: InstalledBlockerApp) {
  const names = settings.blocked_apps || [];
  const custom = (settings.custom_apps || []).find(item => item.package === app.packageName);
  const known = builtInName(app.packageName);
  return (settings.blocked_packages || []).includes(app.packageName)
    || (!!known && names.includes(known)) || (!!custom && names.includes(custom.name));
}

export function toggleBlockerAppSelection(settings: AppSettings, name: string) {
  const selected = (settings.blocked_apps || []).includes(name);
  const packages = [...(BLOCKED_PACKAGE_MAP[name] || []), ...(settings.custom_apps || [])
    .filter(item => item.name === name && item.package).map(item => item.package!)];
  return {
    blocked_apps: selected ? (settings.blocked_apps || []).filter(item => item !== name) : [...(settings.blocked_apps || []), name],
    blocked_packages: selected ? (settings.blocked_packages || []).filter(pkg => !packages.includes(pkg))
      : [...new Set([...(settings.blocked_packages || []), ...packages])],
  };
}

/** Only accepts a real installed package; existing settings and legacy labels are preserved. */
export function selectInstalledBlockerApp(settings: AppSettings, app: InstalledBlockerApp, category = 'Lainnya') {
  const label = app.label.trim();
  const packageName = app.packageName.trim();
  if (!label || !packageName || packageName.length > 120) throw new Error('Aplikasi terpasang tidak valid. Muat ulang daftar aplikasi.');
  const customApps = [...(settings.custom_apps || [])];
  const known = builtInName(packageName);
  const existingIndex = customApps.findIndex(item => item.package === packageName
    || (!item.package && item.name.toLowerCase() === label.toLowerCase()));
  const reservedLabel = label === 'Game' || Object.hasOwn(BLOCKED_PACKAGE_MAP, label);
  const name = known || (existingIndex >= 0 ? customApps[existingIndex].name
    : reservedLabel ? `${label} (aplikasi lain)` : label.slice(0, 60));
  if (!known) {
    if (customApps.some((item, index) => index !== existingIndex && item.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('Aplikasi lain dengan nama ini sudah ada di daftar.');
    }
    if (existingIndex >= 0) customApps[existingIndex] = { ...customApps[existingIndex], package: packageName };
    else customApps.push({ name, package: packageName, category: category === 'Game' ? 'Game' : 'Lainnya' });
  }
  const blockedApps = [...new Set([...(settings.blocked_apps || []), name])];
  const blockedPackages = [...new Set([...(settings.blocked_packages || []), packageName])];
  const effectivePackages = new Set([...blockedPackages,
    ...blockedApps.flatMap(item => BLOCKED_PACKAGE_MAP[item] || []),
    ...customApps.filter(item => blockedApps.includes(item.name)).map(item => item.package).filter(Boolean)]);
  if (blockedApps.length > 30 || effectivePackages.size > 30) throw new Error('Maksimal 30 aplikasi dapat dipilih untuk diblokir.');
  if (customApps.length > 60) throw new Error('Daftar aplikasi tambahan sudah penuh. Hapus aplikasi yang tidak dipakai terlebih dahulu.');
  return { custom_apps: customApps, blocked_apps: blockedApps, blocked_packages: blockedPackages };
}
