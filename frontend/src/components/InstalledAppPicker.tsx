import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Platform, View } from 'react-native';
import { useApp } from '@/src/AppContext';
import { loadInstalledApps } from '@/src/blocker';
import { isInstalledBlockerAppSelected, selectInstalledBlockerApp, type InstalledBlockerApp } from '@/src/blocker-apps';
import { makeStyles, useTheme } from '@/src/theme';
import { Button, Icon, Status, T, Tap } from './ui';

const PAGE_SIZE = 40;

export function InstalledAppPicker() {
  const { settings, updateSettings, setModal, notify, modal } = useApp();
  const s = useStyles(); const { colors } = useTheme();
  const [apps, setApps] = useState<InstalledBlockerApp[]>([]);
  const [loading, setLoading] = useState(Platform.OS === 'android');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const mounted = useRef(false); const loadingRef = useRef(false); const savingRef = useRef(false);
  const reload = useCallback(async () => {
    if (Platform.OS !== 'android' || loadingRef.current) return;
    loadingRef.current = true; setLoading(true); setError('');
    try {
      const installed = await loadInstalledApps();
      if (!mounted.current) return;
      if (!installed) { setError('Daftar aplikasi hanya dapat dibaca pada APK Android, bukan Expo Go. Coba muat ulang pada APK terbaru.'); return; }
      setApps(installed); setVisibleCount(PAGE_SIZE);
    } catch {
      if (mounted.current) setError('Belum dapat membaca aplikasi terpasang. Silakan coba lagi.');
    } finally {
      loadingRef.current = false;
      if (mounted.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    const timer = setTimeout(() => { void reload(); }, 0);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void reload(); });
    return () => { mounted.current = false; clearTimeout(timer); listener.remove(); };
  }, [reload]);
  const add = async (app: InstalledBlockerApp) => {
    if (savingRef.current || isInstalledBlockerAppSelected(settings, app)) return;
    savingRef.current = true; setSaving(app.packageName); setError('');
    try {
      const patch = selectInstalledBlockerApp(settings, app, modal?.category);
      if (await updateSettings(patch)) {
        if (mounted.current) { setModal(null); notify(`${app.label} dipilih untuk diblokir pada jadwal salat.`); }
      } else if (mounted.current) setError('Aplikasi belum berhasil ditambahkan. Ketuk aplikasi untuk mencoba lagi.');
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : 'Aplikasi belum berhasil ditambahkan.');
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving('');
    }
  };
  if (Platform.OS !== 'android') return <View style={s.body} testID="installed-apps-unavailable">
    <T muted size={13}>Daftar aplikasi terpasang hanya tersedia pada APK Android. Browser dan iOS tidak dapat membaca aplikasi di handphone Android.</T>
    <Button testID="add-app-close-button" title="Tutup" variant="secondary" onPress={() => setModal(null)} />
  </View>;
  return <View style={s.body} testID="installed-app-picker">
    <T muted size={12}>Ketuk aplikasi terpasang yang ingin dijeda pada jadwal salat. Nama dan package aplikasi diambil otomatis dari perangkat.</T>
    {loading ? <Status loading message="Memuat aplikasi terpasang…" /> : <>
      {error !== '' && <T testID="add-app-error" size={12} color={colors.error} accessibilityLiveRegion="polite">{error}</T>}
      {!apps.length ? <>
        {!error && <T testID="installed-apps-empty" muted size={12}>Belum ada aplikasi yang dapat ditampilkan. Daftar mengikuti aplikasi yang terlihat oleh Android pada perangkat ini.</T>}
        <Button testID="add-app-retry-button" title="Muat ulang daftar" icon="refresh-outline" variant="secondary" onPress={() => { void reload(); }} />
      </> : <>
        <T size={11} muted>{apps.length} aplikasi tersedia · yang sudah dipilih diberi tanda centang</T>
        {apps.slice(0, visibleCount).map(app => {
          const selected = isInstalledBlockerAppSelected(settings, app);
          return <Tap key={app.packageName} testID={`installed-app-${app.packageName}`} disabled={selected || !!saving} onPress={() => { void add(app); }}
            style={s.appRow} accessibilityLabel={`${app.label}, ${selected ? 'sudah dipilih' : 'tambahkan ke blocker'}`} accessibilityState={{ disabled: selected || !!saving }}>
            {app.icon ? <Image source={{ uri: app.icon.startsWith('data:') ? app.icon : `data:image/png;base64,${app.icon}` }} style={s.appIcon} /> : <View style={s.appIcon}><Icon name="apps-outline" size={20} color={colors.onBrandSecondary} /></View>}
            <View style={s.appCopy}><T size={14} weight="600" numberOfLines={2}>{app.label}</T><T size={10} muted numberOfLines={1}>{app.packageName}</T></View>
            <Icon name={selected ? 'checkmark-circle' : 'add-circle-outline'} size={22} color={selected ? colors.success : colors.brandPrimary} />
          </Tap>;
        })}
        {visibleCount < apps.length && <Button testID="installed-apps-show-more" title="Tampilkan aplikasi lainnya" variant="secondary" disabled={!!saving} onPress={() => setVisibleCount(count => count + PAGE_SIZE)} />}
      </>}
      {!!saving && <T testID="installed-app-saving" size={12} muted accessibilityLiveRegion="polite">Menambahkan aplikasi…</T>}
    </>}
    <T size={10} muted>Pemblokiran mengikuti jadwal yang dipilih dan memerlukan izin Aksesibilitas aktif. Aplikasi sistem penting tetap dikecualikan.</T>
  </View>;
}

const useStyles = makeStyles(c => ({
  body: { gap: 14 },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border },
  appCopy: { flex: 1, minWidth: 0, gap: 2 },
  appIcon: { width: 42, height: 42, borderRadius: 13, justifyContent: 'center', alignItems: 'center', backgroundColor: c.brandSecondary },
}));
