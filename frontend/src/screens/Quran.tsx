import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, Switch, TextInput, View, ViewToken, useWindowDimensions } from 'react-native';
import Slider from '@react-native-community/slider';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useApp } from '@/src/AppContext';
import { hasPro } from '@/src/pro';
import { useAmbient } from '@/src/ambient';
import { api } from '@/src/api';
import { fontFor, makeStyles, useTheme } from '@/src/theme';
import { Badge, Card, Icon, Page, Paper, Status, T, Tap } from '@/src/components/ui';
import { useI18n } from '@/src/i18n';
import { screenText } from '@/src/screenText';
import { downloadSurah, getDownloadedSurah, loadBookmarks, readDownloads, removeDownloadedSurah, setBookmark, type QuranBookmark, type QuranDownload } from '@/src/quranOffline';
import { TabSwipeNativeControl } from '@/src/tab-swipe';

const ARABIC_FONT_SIZES = { small: 24, medium: 28, large: 34 } as const;
type ArabicFontSize = keyof typeof ARABIC_FONT_SIZES;
type AudioOption = { id: string; label: string; url: string };
const READER_VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 50 };

function formatAudioTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function audioOptions(data: any): AudioOption[] {
  return Object.entries(data?.audioFull || {})
    .filter(([, url]) => typeof url === 'string' && !!url)
    .map(([id, url]) => ({ id, label: id === '05' ? 'Misyari Rasyid Alafasy' : `Qari ${id.padStart(2, '0')}`, url: String(url) }));
}

function quranExtras(lang: string) {
  if (lang === 'en') return { bookmarks: 'My bookmarks', bookmarksEmpty: 'No verses saved yet.', bookmarkAdded: 'Verse saved to bookmarks.', bookmarkRemoved: 'Verse bookmark removed.', removeBookmark: 'Remove bookmark', downloads: 'Offline downloads', downloadsEmpty: 'No surahs saved offline yet.', savedOffline: 'Saved offline', removeDownload: 'Remove download', saveOffline: 'Save offline', downloadNeedsPro: 'Offline saving is a Pro feature. Start the free trial first.', downloaded: 'Surah saved for offline reading.', downloadFailed: 'The surah could not be saved offline.', downloadRemoved: 'Surah download removed.', verse: 'verse', versePlural: 'verses', arabicSize: 'Arabic size', fontSizes: { small: 'Small', medium: 'Medium', large: 'Large' }, qari: 'Reciter', offlineUnavailable: 'Surah is not available offline.' };
  if (lang === 'ms') return { bookmarks: 'Penanda saya', bookmarksEmpty: 'Belum ada ayat yang disimpan.', bookmarkAdded: 'Ayat disimpan ke penanda.', bookmarkRemoved: 'Penanda ayat dipadam.', removeBookmark: 'Padam penanda', downloads: 'Muat turun luar talian', downloadsEmpty: 'Belum ada surah yang disimpan luar talian.', savedOffline: 'Disimpan luar talian', removeDownload: 'Padam muat turun', saveOffline: 'Simpan luar talian', downloadNeedsPro: 'Simpan luar talian ialah ciri Pro. Mulakan percubaan percuma dahulu.', downloaded: 'Surah disimpan untuk bacaan luar talian.', downloadFailed: 'Surah belum dapat disimpan luar talian.', downloadRemoved: 'Muat turun surah dipadam.', verse: 'ayat', versePlural: 'ayat', arabicSize: 'Saiz Arab', fontSizes: { small: 'Kecil', medium: 'Sederhana', large: 'Besar' }, qari: 'Qari', offlineUnavailable: 'Surah belum tersedia luar talian.' };
  if (lang === 'ar') return { bookmarks: 'علاماتي', bookmarksEmpty: 'لم تحفظ آيات بعد.', bookmarkAdded: 'تم حفظ الآية.', bookmarkRemoved: 'تم حذف علامة الآية.', removeBookmark: 'حذف العلامة', downloads: 'تنزيلات دون اتصال', downloadsEmpty: 'لم تحفظ سور بعد.', savedOffline: 'محفوظ دون اتصال', removeDownload: 'حذف التنزيل', saveOffline: 'حفظ دون اتصال', downloadNeedsPro: 'الحفظ دون اتصال ميزة Pro. ابدأ التجربة المجانية أولاً.', downloaded: 'تم حفظ السورة للقراءة دون اتصال.', downloadFailed: 'تعذر حفظ السورة دون اتصال.', downloadRemoved: 'تم حذف تنزيل السورة.', verse: 'آية', versePlural: 'آيات', arabicSize: 'حجم العربية', fontSizes: { small: 'صغير', medium: 'متوسط', large: 'كبير' }, qari: 'القارئ', offlineUnavailable: 'السورة غير متاحة دون اتصال.' };
  return { bookmarks: 'Bookmark saya', bookmarksEmpty: 'Belum ada ayat yang disimpan.', bookmarkAdded: 'Ayat disimpan ke bookmark.', bookmarkRemoved: 'Bookmark ayat dihapus.', removeBookmark: 'Hapus bookmark', downloads: 'Unduhan offline', downloadsEmpty: 'Belum ada surah yang disimpan offline.', savedOffline: 'Tersimpan offline', removeDownload: 'Hapus unduhan', saveOffline: 'Simpan offline', downloadNeedsPro: 'Simpan offline adalah fitur Pro. Mulai uji coba gratis terlebih dahulu.', downloaded: 'Surah tersimpan untuk dibaca offline.', downloadFailed: 'Surah belum dapat disimpan offline.', downloadRemoved: 'Unduhan surah dihapus.', verse: 'ayat', versePlural: 'ayat', arabicSize: 'Ukuran Arab', fontSizes: { small: 'Kecil', medium: 'Sedang', large: 'Besar' }, qari: 'Qari', offlineUnavailable: 'Surah belum tersedia offline.' };
}

function downloadStatusLabel(status: QuranDownload['status'], lang: string) {
  const labels: Record<string, Record<QuranDownload['status'], string>> = {
    id: { downloading: 'Mengunduh…', saved: 'Tersimpan offline', failed: 'Gagal · coba lagi' },
    en: { downloading: 'Downloading…', saved: 'Saved offline', failed: 'Failed · try again' },
    ms: { downloading: 'Memuat turun…', saved: 'Disimpan luar talian', failed: 'Gagal · cuba lagi' },
    ar: { downloading: 'جارٍ التنزيل…', saved: 'محفوظ دون اتصال', failed: 'فشل · حاول مجددًا' },
  };
  return (labels[lang] || labels.id)[status];
}

function BookmarkList({ bookmarks, surahs, onOpen, onRemove, tx }: { bookmarks: QuranBookmark[]; surahs: any[]; onOpen: (item: QuranBookmark) => void; onRemove: (item: QuranBookmark) => void; tx: any }) {
  return <Card testID="quran-bookmarks-panel" style={{ gap: 8 }}>
    <T size={14} weight="800">{tx.bookmarks}</T>
    {!bookmarks.length && <T size={11} muted>{tx.bookmarksEmpty}</T>}
    {bookmarks.map(item => {
      const surah = surahs.find(value => value.nomor === item.surah);
      return <View key={`${item.surah}:${item.verse}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
        <Tap testID={`quran-bookmark-${item.surah}-${item.verse}-open`} style={{ flex: 1, gap: 2 }} onPress={() => onOpen(item)}>
          <T size={13} weight="700">{surah?.namaLatin || `Surah ${item.surah}`} · {tx.verse} {item.verse}</T>
          {surah?.arti && <T size={10} muted>{surah.arti}</T>}
        </Tap>
        <Tap testID={`quran-bookmark-${item.surah}-${item.verse}-remove`} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} onPress={() => onRemove(item)} accessibilityLabel={tx.removeBookmark}><Icon name="trash-outline" size={18} /></Tap>
      </View>;
    })}
  </Card>;
}

function DownloadList({ downloads, onOpen, onRemove, tx, lang }: { downloads: QuranDownload[]; onOpen: (item: QuranDownload) => void; onRemove: (item: QuranDownload) => void; tx: any; lang: string }) {
  return <Card testID="quran-downloads-panel" style={{ gap: 8 }}>
    <T size={14} weight="800">{tx.downloads}</T>
    {!downloads.length && <T size={11} muted>{tx.downloadsEmpty}</T>}
    {downloads.map(item => <View key={item.number} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
      <Tap testID={`quran-download-${item.number}-open`} style={{ flex: 1, gap: 2 }} onPress={() => item.status === 'saved' && onOpen(item)} disabled={item.status !== 'saved'}>
        <T size={13} weight="700">{item.name}</T><T size={10} muted>{item.verses ? `${item.verses} ${tx.versePlural} · ` : ''}{downloadStatusLabel(item.status, lang)}</T>
      </Tap>
      <Tap testID={`quran-download-${item.number}-remove`} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} onPress={() => onRemove(item)} accessibilityLabel={tx.removeDownload}><Icon name="trash-outline" size={18} /></Tap>
    </View>)}
  </Card>;
}

export function Quran() {
  const { read, settings, user, go, notify } = useApp(); const s = useStyles(); const { colors } = useTheme();
  const { lang } = useI18n(); const tx = { ...quranExtras(lang), ...screenText(lang).quran } as any;
  const [search, setSearch] = useState(''); const [filter, setFilter] = useState('Semua');
  const [panel, setPanel] = useState<'bookmarks' | 'downloads' | null>(null); const [downloading, setDownloading] = useState<number | null>(null);
  const query = useQuery({ queryKey: ['quran', user?.user_id], queryFn: async () => {
    try { return (await api('/quran')).data; }
    catch {
      const saved = user ? await readDownloads(user.user_id) : [];
      return saved.map(item => ({ nomor: item.number, namaLatin: item.name, nama: item.arabicName || '', jumlahAyat: item.verses, tempatTurun: '', arti: '' }));
    }
  }, staleTime: 3600000 });
  const bookmarksQuery = useQuery({ queryKey: ['quran-bookmarks', user?.user_id], enabled: !!user, queryFn: () => loadBookmarks(user.user_id) });
  const downloadsQuery = useQuery({ queryKey: ['quran-downloads', user?.user_id], enabled: !!user, queryFn: () => readDownloads(user.user_id) });
  const queryClient = useQueryClient();
  const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  const items = (query.data || []).filter((q: any) => (normalize(q.namaLatin).includes(normalize(search)) || q.arti.toLowerCase().includes(search.toLowerCase()) || String(q.nomor) === search) && (filter === 'Semua' || (filter === 'Makkiyah' ? q.tempatTurun === 'Mekah' : q.tempatTurun === 'Madinah')));
  const filterLabel = (v: string) => v === 'Semua' ? tx.filterAll : v === 'Makkiyah' ? tx.makki : tx.madani;
  const bookmarks: QuranBookmark[] = bookmarksQuery.data || [];
  const downloads: QuranDownload[] = downloadsQuery.data || [];
  const downloadFor = (number: number) => downloads.find(item => item.number === number);
  const downloaded = (number: number) => downloadFor(number)?.status === 'saved';
  const toggleBookmark = async (item: QuranBookmark, enabled: boolean) => {
    if (!user) return;
    try { const next = await setBookmark(user.user_id, item, enabled); queryClient.setQueryData(['quran-bookmarks', user.user_id], next); notify(enabled ? tx.bookmarkAdded : tx.bookmarkRemoved); }
    catch (error: any) { notify(error.message); }
  };
  const saveSurahOffline = async (number: number) => {
    if (!hasPro(settings)) { notify(tx.downloadNeedsPro); go('pro'); return; }
    if (!user || downloading !== null) return;
    setDownloading(number);
    try { const item = await downloadSurah(user.user_id, number); queryClient.setQueryData(['quran-downloads', user.user_id], [item, ...downloads.filter(value => value.number !== number)]); notify(tx.downloaded); }
    catch (error: any) { if (user) queryClient.setQueryData(['quran-downloads', user.user_id], await readDownloads(user.user_id)); notify(error.message || tx.downloadFailed); }
    finally { setDownloading(null); }
  };
  const removeDownload = async (item: QuranDownload) => { if (!user) return; await removeDownloadedSurah(user.user_id, item.number); queryClient.setQueryData(['quran-downloads', user.user_id], downloads.filter(value => value.number !== item.number)); notify(tx.downloadRemoved); };
  const header = !search && filter === 'Semua' ? <View style={{ gap: 10 }}>
    <Tap testID="quran-continue-button" style={s.readingCard} onPress={() => read(settings.last_surah)}><LinearGradient colors={[colors.brandDeep, colors.solidStrong]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.readingBg} /><View style={{ flex: 1, gap: 6 }}><T size={10} weight="700" color={colors.heroMuted}>{tx.eyebrow}</T><T size={18} weight="800" color={colors.heroInk}>{settings.last_verse > 1 ? tx.continueReading : tx.startBismillah}</T><T size={12} color={colors.heroMuted}>{settings.last_verse > 1 ? tx.surahVerse(settings.last_surah, settings.last_verse) : tx.fullList}</T></View><View style={s.bookArt}><Icon name="book" size={36} color={colors.heroInk} /></View></Tap>
    <View style={s.readerShortcuts}><Tap testID="quran-bookmarks-button" style={s.shortcut} onPress={() => setPanel(panel === 'bookmarks' ? null : 'bookmarks')}><Icon name="bookmark-outline" size={17} color={colors.brandDeep} /><T size={11} weight="700" color={colors.brandDeep}>{tx.bookmarks} ({bookmarks.length})</T></Tap><Tap testID="quran-downloads-button" style={s.shortcut} onPress={() => setPanel(panel === 'downloads' ? null : 'downloads')}><Icon name="cloud-download-outline" size={17} color={colors.brandDeep} /><T size={11} weight="700" color={colors.brandDeep}>{tx.downloads} ({downloads.length})</T></Tap></View>
    {panel === 'bookmarks' && <BookmarkList bookmarks={bookmarks} surahs={query.data || []} onOpen={item => read(item.surah, item.verse)} onRemove={item => void toggleBookmark(item, false)} tx={tx} />}
    {panel === 'downloads' && <DownloadList downloads={downloads} onOpen={item => read(item.number)} onRemove={item => void removeDownload(item)} tx={tx} lang={lang} />}
  </View> : null;
  return <Page title={tx.title} subtitle={tx.subtitle} scroll={false}>
    <View style={s.search}><Icon name="search-outline" color={colors.muted} size={20} /><TextInput testID="quran-search-input" placeholder={tx.searchPlaceholder} placeholderTextColor={colors.muted} value={search} onChangeText={setSearch} style={s.searchInput} />{search !== '' && <Tap testID="quran-search-clear-button" style={s.smallButton} onPress={() => setSearch('')}><Icon name="close" size={18} /></Tap>}</View>
    <View style={s.chipRow}><TabSwipeNativeControl><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipContent}>{['Semua', 'Makkiyah', 'Madaniyah'].map(value => <Tap testID={`quran-filter-${value.toLowerCase()}`} key={value} onPress={() => setFilter(value)} style={[s.chip, filter === value && s.chipActive]}><T size={12} weight="600" color={filter === value ? colors.onBrandPrimary : colors.onSurfaceTertiary}>{filterLabel(value)}</T></Tap>)}</ScrollView></TabSwipeNativeControl></View>
    {query.isLoading || query.error ? <Status loading={query.isLoading} error={query.error} retry={query.refetch} /> : <FlatList testID="quran-surah-list" data={items} keyExtractor={item => String(item.nomor)} contentContainerStyle={s.list} showsVerticalScrollIndicator={false} ListHeaderComponent={header}
      ListEmptyComponent={<Card><T testID="quran-empty-state" muted style={{ textAlign: 'center' }}>{tx.empty}</T></Card>}
      renderItem={({ item }) => { const saved = downloadFor(item.nomor); const busy = downloading === item.nomor || saved?.status === 'downloading'; const failed = saved?.status === 'failed'; return <View style={s.surahRow}><Tap testID={`surah-${item.nomor}-button`} onPress={() => read(item.nomor)} style={s.surahMain}><View style={s.number}><T size={12} weight="800" color={colors.onBrandPrimary}>{item.nomor}</T></View><View style={{ flex: 1, gap: 2 }}><T size={15} weight="700">{item.namaLatin}</T><T size={10} muted>{item.arti} · {item.jumlahAyat} {tx.verses} · {item.tempatTurun === 'Mekah' ? tx.makki : tx.madani}</T>{saved && <T size={9} color={failed ? colors.error : busy ? colors.muted : colors.success}>{downloadStatusLabel(saved.status, lang)}</T>}</View><T arabic size={22} color={colors.brandTertiary}>{item.nama}</T></Tap><Tap testID={`surah-${item.nomor}-download-button`} style={s.downloadButton} onPress={() => void saveSurahOffline(item.nomor)} disabled={busy} accessibilityLabel={saved ? downloadStatusLabel(saved.status, lang) : tx.saveOffline}><Icon name={busy ? 'hourglass-outline' : failed ? 'alert-circle-outline' : downloaded(item.nomor) ? 'checkmark-circle' : hasPro(settings) ? 'cloud-download-outline' : 'lock-closed-outline'} size={19} color={failed ? colors.error : downloaded(item.nomor) ? colors.success : colors.brandDeep} /></Tap></View>; }}
      ListFooterComponent={<T size={10} muted style={s.source}>{tx.listSource}</T>} />}
  </Page>;
}

function ReaderContent({ data }: { data: any }) {
  const { settings, updateSettings, updateReadingProgress, surah, readerVerse, user, notify, setModal, go } = useApp(); const { active } = useAmbient(); const playing: string[] = active; const s = useStyles(); const { colors } = useTheme();
  const { lang } = useI18n(); const tx = { ...quranExtras(lang), ...screenText(lang).quran } as any; const queryClient = useQueryClient();
  const listRef = useRef<FlatList>(null); const trackedProgress = useRef(`${settings.last_surah}:${settings.last_verse}`);
  const bookmarksQuery = useQuery({ queryKey: ['quran-bookmarks', user?.user_id], enabled: !!user, queryFn: () => loadBookmarks(user.user_id) });
  const downloadsQuery = useQuery({ queryKey: ['quran-downloads', user?.user_id], enabled: !!user, queryFn: () => readDownloads(user.user_id) });
  const bookmarkKeys = useMemo(() => new Set((bookmarksQuery.data || []).map(item => `${item.surah}:${item.verse}`)), [bookmarksQuery.data]);
  const downloads: QuranDownload[] = downloadsQuery.data || [];
  const pendingScroll = useRef<number | null>(readerVerse ? Math.min(readerVerse, data.ayat.length) - 1 : settings.last_surah === surah && settings.last_verse > 1 ? Math.min(settings.last_verse, data.ayat.length) - 1 : null);
  const options = useMemo(() => audioOptions(data), [data]);
  const selected = options.find(item => item.id === settings.quran_qari_id) || options[0];
  const [selectedQari, setSelectedQari] = useState(selected?.id || settings.quran_qari_id || '05');
  const [seekValue, setSeekValue] = useState<number | null>(null); const [downloading, setDownloading] = useState(false);
  const arabicSize = (settings.quran_font_size || 'medium') as ArabicFontSize;
  // useAudioPlayer stops/releases the native player on unmount. A later cleanup
  // must not call pause() on that already-released shared object when going back.
  const recitation = useAudioPlayer(null); const recitationStatus = useAudioPlayerStatus(recitation);
  const currentAudio = options.find(item => item.id === selectedQari) || selected;
  useEffect(() => { if (currentAudio?.url) { recitation.pause(); recitation.replace(currentAudio.url); } }, [currentAudio?.id, currentAudio?.url, recitation]);
  useEffect(() => { if (recitationStatus.error) notify(tx.audioError); }, [recitationStatus.error, notify, tx.audioError]);
  const changeQari = (id: string) => { setSelectedQari(id); void updateSettings({ quran_qari_id: id }); };
  const play = () => { if (!currentAudio) return notify(tx.audioUnavailable); if (recitationStatus.playing) recitation.pause(); else { if (recitationStatus.duration > 0 && recitationStatus.currentTime >= recitationStatus.duration - 0.5) void recitation.seekTo(0); recitation.play(); } };
  const bookmarksToggle = async (verse: number) => { if (!user) return; const item = { surah, verse }; const enabled = !bookmarkKeys.has(`${surah}:${verse}`); try { const next = await setBookmark(user.user_id, item, enabled); queryClient.setQueryData(['quran-bookmarks', user.user_id], next); notify(enabled ? tx.bookmarkAdded : tx.bookmarkRemoved); } catch (error: any) { notify(error.message); } };
  const saveOffline = async () => { if (!hasPro(settings)) { notify(tx.downloadNeedsPro); go('pro'); return; } if (!user || downloading) return; setDownloading(true); try { const item = await downloadSurah(user.user_id, surah); queryClient.setQueryData(['quran-downloads', user.user_id], [item, ...downloads.filter(value => value.number !== surah)]); notify(tx.downloaded); } catch (error: any) { if (user) queryClient.setQueryData(['quran-downloads', user.user_id], await readDownloads(user.user_id)); notify(error.message || tx.downloadFailed); } finally { setDownloading(false); } };
  const onViewableItemsChanged = useMemo(() => ({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const verse = viewableItems.find(item => item.isViewable !== false && item.item?.nomorAyat)?.item?.nomorAyat;
    if (!verse) return;
    const progressKey = `${surah}:${verse}`;
    if (trackedProgress.current === progressKey) return;
    trackedProgress.current = progressKey;
    updateReadingProgress(surah, verse);
  }, [surah, updateReadingProgress]);
  const viewabilityConfig = READER_VIEWABILITY_CONFIG;
  const shownTime = seekValue ?? recitationStatus.currentTime; const duration = recitationStatus.duration || 0;
  const { width: windowWidth } = useWindowDimensions();
  // Below 480dp the single-row controls overflow on small phones; split into two rows.
  const wideLayout = windowWidth >= 480;
  const controlsPad = windowWidth < 380 ? 16 : 22;
  const translationSwitch = <View style={s.switchLabel}><T size={11} muted>{tx.translation}</T><Switch testID="reader-translation-switch" value={settings.translation} onValueChange={(value) => updateSettings({ translation: value })} trackColor={{ false: colors.borderStrong, true: colors.brandPrimary }} thumbColor={colors.white} /></View>;
  const latinSwitch = <View style={s.switchLabel}><T size={11} muted>{tx.latin}</T><Switch testID="reader-latin-switch" value={settings.latin} onValueChange={(value) => updateSettings({ latin: value })} trackColor={{ false: colors.borderStrong, true: colors.brandPrimary }} thumbColor={colors.white} /></View>;
  const ambientButton = <Tap testID="reader-ambient-button" style={[s.audioButton, playing.length > 0 && s.audioActive]} onPress={() => setModal({ type: 'ambient' })} accessibilityLabel={tx.ambientLabel}><Icon name={playing.includes('cat') && !playing.includes('rain') ? 'paw-outline' : 'rainy-outline'} size={18} color={playing.length > 0 ? colors.onBrandPrimary : colors.onSurfaceTertiary} /><Icon name="options-outline" size={14} color={playing.length > 0 ? colors.onBrandPrimary : colors.onSurfaceTertiary} /></Tap>;
  const playButton = <Tap testID="reader-audio-button" style={[s.audioButton, s.playButton, wideLayout ? null : { flex: 1 }]} onPress={play}><Icon name={recitationStatus.playing ? 'pause' : 'play'} size={18} color={colors.onBrandPrimary} /><T size={11} weight="700" color={colors.onBrandPrimary}>{recitationStatus.playing ? tx.pause : tx.murottal}</T></Tap>;
  const downloadButton = (() => { const saved = downloads.find(item => item.number === surah); const failed = saved?.status === 'failed'; const busy = downloading || saved?.status === 'downloading'; return <Tap testID="reader-download-button" style={s.audioButton} onPress={() => void saveOffline()} disabled={busy} accessibilityLabel={saved ? downloadStatusLabel(saved.status, lang) : tx.saveOffline}><Icon name={busy ? 'hourglass-outline' : failed ? 'alert-circle-outline' : saved?.status === 'saved' ? 'checkmark-circle' : hasPro(settings) ? 'cloud-download-outline' : 'lock-closed-outline'} size={18} color={failed ? colors.error : saved?.status === 'saved' ? colors.success : colors.brandDeep} /></Tap>; })();
  return <>
    <View style={[s.readerControls, wideLayout ? null : s.readerControlsStacked]}>
      {wideLayout ? <>
        {translationSwitch}
        {latinSwitch}
        <View style={{ flex: 1 }} />
        {ambientButton}
        {playButton}
        {downloadButton}
      </> : <>
        <View style={[s.readerSwitchesRow, { paddingHorizontal: controlsPad }]}>
          {translationSwitch}
          {latinSwitch}
        </View>
        <View style={[s.readerActionsRow, { paddingHorizontal: controlsPad }]}>
          {playButton}
          {ambientButton}
          {downloadButton}
        </View>
      </>}
    </View>
    <View style={s.fontControls}><T size={11} muted>{tx.arabicSize}</T>{(Object.keys(ARABIC_FONT_SIZES) as ArabicFontSize[]).map(size => <Tap key={size} testID={`reader-font-size-${size}`} onPress={() => updateSettings({ quran_font_size: size })} style={[s.fontChip, arabicSize === size && s.fontChipActive]}><T size={11} weight="700" color={arabicSize === size ? colors.onBrandPrimary : colors.onSurfaceTertiary}>{tx.fontSizes[size]}</T></Tap>)}</View>
    {options.length > 0 && <View style={s.qariRow}><T size={11} muted>{tx.qari}</T><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.qariContent}>{options.map(option => <Tap key={option.id} testID={`reader-qari-${option.id}`} onPress={() => changeQari(option.id)} style={[s.qariChip, currentAudio?.id === option.id && s.qariChipActive]}><T size={10} weight="700" color={currentAudio?.id === option.id ? colors.onBrandPrimary : colors.onSurfaceTertiary}>{option.label}</T></Tap>)}</ScrollView></View>}
     {currentAudio && <View style={s.audioProgress}><T size={10} muted>{formatAudioTime(shownTime)}</T><Slider testID="reader-audio-seek" style={s.audioSlider} minimumValue={0} maximumValue={Math.max(duration, 1)} value={Math.min(shownTime, Math.max(duration, 1))} onValueChange={(value: number) => setSeekValue(value)} onSlidingComplete={(value: number) => { void recitation.seekTo(value); setSeekValue(null); }} minimumTrackTintColor={colors.brandPrimary} maximumTrackTintColor={colors.borderStrong} thumbTintColor={colors.brandTertiary} disabled={!duration} /><T size={10} muted>{formatAudioTime(duration)}</T></View>}
    <FlatList ref={listRef} testID="reader-verse-list" data={data.ayat} keyExtractor={item => String(item.nomorAyat)} showsVerticalScrollIndicator={false} contentContainerStyle={s.list} initialNumToRender={Math.max(12, settings.last_surah === surah ? Math.min(settings.last_verse, data.ayat.length) : 1)} viewabilityConfig={viewabilityConfig} onViewableItemsChanged={onViewableItemsChanged}
      onContentSizeChange={() => { if (pendingScroll.current !== null) { const index = pendingScroll.current; pendingScroll.current = null; listRef.current?.scrollToIndex({ index, animated: false }); } }} onScrollToIndexFailed={({ index, averageItemLength }) => { pendingScroll.current = index; listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false }); }}
      ListHeaderComponent={<Card style={s.readerHero}><Badge text={tx.ayatBadge(data.tempatTurun === 'Mekah' ? tx.makki : data.tempatTurun === 'Madinah' ? tx.madani : data.tempatTurun, data.jumlahAyat)} /><T arabic size={34} color={colors.brandTertiary}>{data.nama}</T><T size={20} weight="800">{data.namaLatin}</T><T muted size={12}>{data.arti}</T>{surah !== 1 && surah !== 9 && <T arabic size={24} style={{ textAlign: 'center', marginTop: 10 }}>بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ</T>}</Card>}
      renderItem={({ item }) => { const bookmarked = bookmarkKeys.has(`${surah}:${item.nomorAyat}`); return <Paper testID={`verse-${item.nomorAyat}`} style={s.verse}><View style={s.verseTop}><View style={s.verseNumber}><T size={11} color={colors.brandDeep} weight="800">{surah}:{item.nomorAyat}</T></View><View style={s.verseActions}><Tap testID={`verse-${item.nomorAyat}-share-button`} style={s.smallButton} onPress={() => setModal({ type: 'share-verse', verse: { ...item, surah: data.namaLatin, number: surah } })}><Icon name="share-social-outline" size={18} color={colors.paperMuted} /></Tap><Tap testID={`verse-${item.nomorAyat}-bookmark-button`} style={s.smallButton} onPress={() => void bookmarksToggle(item.nomorAyat)}><Icon name={bookmarked ? 'bookmark' : 'bookmark-outline'} size={19} color={bookmarked ? colors.brandDeep : colors.paperMuted} /></Tap></View></View><T arabic paper size={ARABIC_FONT_SIZES[arabicSize]} testID={`verse-${item.nomorAyat}-arabic`} style={s.arabic}>{item.teksArab}</T>{settings.latin && item.teksLatin && <T paper testID={`verse-${item.nomorAyat}-latin`} size={12} weight="600" color={colors.brandDeep} style={s.latin}>{item.teksLatin}</T>}{settings.translation && <T paper muted testID={`verse-${item.nomorAyat}-translation`} size={13} style={s.translation}>{item.teksIndonesia}</T>}</Paper>; }} ListFooterComponent={<T muted size={10} style={s.source}>{tx.readerSource}</T>} />
  </>;
}

export function Reader() {
  const { surah, user, readerVerse } = useApp(); const { lang } = useI18n(); const tx = { ...quranExtras(lang), ...screenText(lang).quran } as any;
  const query = useQuery({ queryKey: ['surah', surah, readerVerse], queryFn: async () => { const cached = user ? await getDownloadedSurah(user.user_id, surah) : null; return cached || (await api(`/quran/${surah}`)).data; }, staleTime: 3600000 });
  return <Page title={query.data?.namaLatin || tx.readerTitle} subtitle={query.data ? tx.readerSubtitle : tx.offlineUnavailable} scroll={false}>{query.isLoading || query.error ? <Status loading={query.isLoading} error={query.error} retry={query.refetch} /> : <ReaderContent key={`${surah}:${readerVerse || ''}`} data={query.data} />}</Page>;
}

const useStyles = makeStyles(c => ({
  search: { marginHorizontal: 22, backgroundColor: c.glass, borderWidth: 1, borderColor: c.border, borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10, height: 50 }, searchInput: { flex: 1, fontFamily: fontFor('500'), fontSize: 13, color: c.onSurface, height: 48, outlineWidth: 0 },
  chipRow: { height: 56, flexShrink: 0 }, chipContent: { paddingHorizontal: 22, alignItems: 'center', gap: 8 }, chip: { height: 36, flexShrink: 0, paddingHorizontal: 18, justifyContent: 'center', borderRadius: 12, backgroundColor: c.glass, borderWidth: 1, borderColor: c.border }, chipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  list: { paddingHorizontal: 22, paddingBottom: 28, gap: 10 }, readingCard: { padding: 20, borderRadius: 24, marginBottom: 0, flexDirection: 'row', alignItems: 'center', gap: 8, overflow: 'hidden' }, readingBg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, bookArt: { width: 64, height: 78, borderRadius: 22, backgroundColor: c.glassStrong, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-9deg' }] },
  readerShortcuts: { flexDirection: 'row', gap: 8 }, shortcut: { flex: 1, minHeight: 42, borderRadius: 14, backgroundColor: c.paperTint, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }, surahRow: { flexDirection: 'row', gap: 8, alignItems: 'center', padding: 8, borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }, surahMain: { flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center', padding: 4 }, downloadButton: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: c.paperTint }, number: { width: 40, height: 40, borderRadius: 13, backgroundColor: c.brandPrimary, alignItems: 'center', justifyContent: 'center' },
  source: { textAlign: 'center', marginTop: 20 }, readerControls: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, paddingBottom: 8, gap: 6 }, readerControlsStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 6, paddingHorizontal: 0 }, readerSwitchesRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 34 }, readerActionsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 }, switchLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 }, audioButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, minWidth: 44, paddingHorizontal: 8, borderRadius: 14, backgroundColor: c.glass, borderWidth: 1, borderColor: c.border }, audioActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary }, playButton: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary, paddingHorizontal: 14 },
  fontControls: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, gap: 7, paddingBottom: 8 }, fontChip: { minWidth: 46, minHeight: 34, paddingHorizontal: 10, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.glass, borderWidth: 1, borderColor: c.border }, fontChipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary }, qariRow: { paddingHorizontal: 22, gap: 6, paddingBottom: 4 }, qariContent: { gap: 7 }, qariChip: { minHeight: 32, paddingHorizontal: 11, borderRadius: 10, justifyContent: 'center', backgroundColor: c.glass, borderWidth: 1, borderColor: c.border }, qariChipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary }, audioProgress: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, gap: 6, paddingBottom: 10 }, audioSlider: { flex: 1, height: 32 },
  readerHero: { alignItems: 'center', gap: 5, marginBottom: 6, paddingVertical: 22 }, verse: { gap: 12, padding: 16 }, verseTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, verseNumber: { backgroundColor: c.paperTint, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 6 }, verseActions: { flexDirection: 'row', gap: 2 }, smallButton: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }, arabic: { writingDirection: 'rtl', textAlign: 'right' }, latin: { lineHeight: 19, fontStyle: 'italic' }, translation: { lineHeight: 22 },
}));
