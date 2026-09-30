import React, { useEffect, useMemo, useRef } from 'react';
import { BackHandler, I18nManager, Platform, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useApp, ScreenName } from '@/src/AppContext';
import { makeStyles, useTheme } from '@/src/theme';
import { Icon, T, Tap } from '@/src/components/ui';
import { GlobalOverlay, Toast } from '@/src/components/GlobalOverlay';
import { PrayerNotifications } from '@/src/components/PrayerNotifications';
import { AlarmScheduler } from '@/src/components/AlarmScheduler';
import { AdhanPlayer } from '@/src/components/AdhanPlayer';
import { WidgetSync } from '@/src/components/WidgetSync';
import { Alarms } from '@/src/screens/Alarms';
import { Loading, Welcome } from '@/src/screens/Welcome';
import { Intro } from '@/src/screens/Intro';
import { Home } from '@/src/screens/Home';
import { Quran, Reader } from '@/src/screens/Quran';
import { Focus } from '@/src/screens/Focus';
import { Progress, Achievements } from '@/src/screens/Progress';
import { Qibla } from '@/src/screens/Qibla';
import { Pro, Settings } from '@/src/screens/Settings';
import { Hajj } from '@/src/screens/Hajj';
import { SunnahScreen } from '@/src/screens/Sunnah';
import { SunnahNotifications } from '@/src/components/SunnahNotifications';
import { useI18n } from '@/src/i18n';
import { storage } from '@/src/utils/storage';
import { ANDROID_POWER_GUIDE_KEY } from '@/src/android-power-guide';
import { isNativeBlockerModuleAvailable } from '@/src/blocker';
import { markNestedTabSwipe, resetNestedTabSwipe, TabSwipeProvider, wasNestedTabSwipeStarted } from '@/src/tab-swipe';

const TABS: { key: ScreenName; label: 'tab.home' | 'tab.qibla' | 'tab.focus' | 'tab.quran' | 'tab.progress'; icon: string; selected: string }[] = [
  { key: 'home', label: 'tab.home', icon: 'home-outline', selected: 'home' },
  { key: 'qibla', label: 'tab.qibla', icon: 'compass-outline', selected: 'compass' },
  { key: 'focus', label: 'tab.focus', icon: 'shield-half-outline', selected: 'shield-half' },
  { key: 'quran', label: 'tab.quran', icon: 'book-outline', selected: 'book' },
  { key: 'progress', label: 'tab.progress', icon: 'flame-outline', selected: 'flame' },
];
export default function Index() {
  const { user, loading, settings, screen, go, goBack, routeStack, modal, setModal, introDone, showIntro } = useApp(); const { colors, scheme } = useTheme(); const s = useStyles(); const { t } = useI18n();
  const { width: windowWidth } = useWindowDimensions();
  const pendingBlocker = useRef<any>(null);
  const checkedPowerGuide = useRef(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (modal) { setModal(null); return true; }
      if (routeStack.length) { goBack(); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [goBack, modal, routeStack.length, setModal]);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const openBlocker = (url?: string) => {
      if (!url) return;
      const parsed = Linking.parse(url);
      const hostname = String((parsed as any).hostname || '');
      if (parsed.path !== 'blocker' && hostname !== 'blocker' && !url.startsWith('azam://blocker')) return;
      const query = parsed.queryParams || {};
      const payload = { type: 'blocker', nativeBlocker: true, date: String(query.date || ''), prayer: String(query.prayer || 'Magrib'), targetPackage: String(query.targetPackage || '') };
      if (!payload.date) return;
      if (!user || !settings) { pendingBlocker.current = payload; return; }
      setModal(payload);
    };
    const subscription = Linking.addEventListener('url', event => openBlocker(event.url));
    void Linking.getInitialURL().then(url => openBlocker(url || undefined)).catch(() => {});
    return () => subscription.remove();
  }, [setModal, user, settings]);
  useEffect(() => {
    if (pendingBlocker.current && user && settings) { const payload = pendingBlocker.current; pendingBlocker.current = null; setModal(payload); }
  }, [setModal, user, settings]);
  const tabScreen = TABS.some(tab => tab.key === screen);
  const screens: Record<ScreenName, React.ReactNode> = { home: <Home />, quran: <Quran />, focus: <Focus />, progress: <Progress />, reader: <Reader />, qibla: <Qibla />, achievements: <Achievements />, settings: <Settings />, pro: <Pro />, hajj: <Hajj />, alarms: <Alarms />, sunnah: <SunnahScreen /> };
  const needsIntro = showIntro || (!user && introDone === false) || (!!user && settings && !settings.onboarded);
  useEffect(() => {
    if (Platform.OS !== 'android' || !isNativeBlockerModuleAvailable() || needsIntro || !user?.user_id || !settings?.onboarded || modal || checkedPowerGuide.current) return;
    checkedPowerGuide.current = true;
    void (async () => {
      const shown = await storage.getItem(ANDROID_POWER_GUIDE_KEY, false);
      if (shown) return;
      await storage.setItem(ANDROID_POWER_GUIDE_KEY, true);
      setModal({ type: 'info', title: t('settings.powerGuideTitle'), message: t('settings.powerGuideMessage'), actionTitle: t('settings.powerGuideAction'), action: () => Linking.openSettings() });
    })();
  }, [modal, needsIntro, settings?.onboarded, setModal, t, user?.user_id]);
  const tabSwipeGesture = useMemo(() => {
    const currentIndex = TABS.findIndex(tab => tab.key === screen);
    const edgeStartOnly = screen === 'qibla';
    const frameWidth = Math.min(windowWidth, 560);
    const frameLeft = Math.max(0, (windowWidth - frameWidth) / 2);
    return Gesture.Pan()
      .enabled(currentIndex >= 0 && !modal && routeStack.length === 0)
      .runOnJS(true)
      .activeOffsetX([-20, 20])
      .failOffsetY([-14, 14])
      .onTouchesDown((event, stateManager) => {
        resetNestedTabSwipe();
        if (!edgeStartOnly) return;
        const touch = event.allTouches[0];
        if (!touch) return;
        const localX = touch.absoluteX - frameLeft;
        const startsNearSide = (localX >= 28 && localX <= 72)
          || (localX >= frameWidth - 72 && localX <= frameWidth - 28);
        if (!startsNearSide) stateManager.fail();
      })
      .onEnd(event => {
        if (wasNestedTabSwipeStarted()) return;
        const dx = event.translationX;
        const dy = event.translationY;
        if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
        const step = I18nManager.isRTL ? (dx > 0 ? 1 : -1) : (dx < 0 ? 1 : -1);
        const nextTab = TABS[currentIndex + step];
        if (nextTab) go(nextTab.key);
      });
  }, [go, modal, routeStack.length, screen, windowWidth]);
  const tabSwipeContext = useMemo(() => ({
    parentGesture: tabSwipeGesture,
    enabled: tabScreen && !modal && routeStack.length === 0,
    markNestedGesture: markNestedTabSwipe,
  }), [modal, routeStack.length, tabScreen, tabSwipeGesture]);
  return <View style={s.root}><StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    <SafeAreaView style={s.frame} edges={user && !needsIntro ? ['top', 'bottom'] : []}>
      {loading || introDone === null ? <Loading /> : needsIntro ? <Intro /> : !user ? <Welcome /> : <>
        <TabSwipeProvider value={tabSwipeContext}><GestureDetector gesture={tabSwipeGesture}><View testID="main-tab-swipe-area" style={s.content}>{screens[screen as ScreenName]}</View></GestureDetector></TabSwipeProvider>
        {tabScreen && <View style={s.navWrap}><View style={s.nav}>{TABS.map(tab => {
          const active = screen === tab.key;
          return <Tap testID={`tab-${tab.key}`} key={tab.key} onPress={() => go(tab.key)} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: active }}>
            {active && <Animated.View entering={FadeIn.duration(250)} style={s.tabActiveBg}><LinearGradient colors={[colors.brandTertiary, colors.brandDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.tabGradient} /></Animated.View>}
            <Icon name={active ? tab.selected : tab.icon} size={22} color={active ? colors.onBrandPrimary : colors.onSurfaceTertiary} /><T size={9} weight="700" color={active ? colors.onBrandPrimary : colors.onSurfaceTertiary}>{t(tab.label)}</T>
          </Tap>;
        })}</View></View>}
        <PrayerNotifications /><SunnahNotifications /><AlarmScheduler /><AdhanPlayer /><WidgetSync />
      </>}
      {!modal && <Toast />}
    </SafeAreaView><GlobalOverlay />
  </View>;
}
const useStyles = makeStyles(c => ({
  root: { flex: 1, backgroundColor: c.pageTop }, frame: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: c.pageTop }, content: { flex: 1 },
  navWrap: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, backgroundColor: c.pageBottom },
  nav: { flexDirection: 'row', justifyContent: 'space-between', borderRadius: 26, padding: 6, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, gap: 2, shadowColor: c.black, shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
  tab: { flex: 1, minHeight: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 4, overflow: 'hidden' }, tabActiveBg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, tabGradient: { flex: 1, borderRadius: 20 },
}));
