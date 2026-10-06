import { useEffect, useRef, useState, type RefObject } from 'react';
import { AppState, Platform, type ScrollView, type View } from 'react-native';
import { useApp } from './AppContext';
import { isTutorialScheduleReady, PRAYER_TUTORIAL_MODAL, prayerTutorialKey, type TutorialPrayer } from './prayer-checkin-tutorial';
import { storage } from './utils/storage';

/** Wait for onboarding, permission sheets, Home layout and foreground before offering the guide. */
export function usePrayerCheckinTutorial({ ready, schedule, row, scroll, scrollOffset, rowWidth }: {
  ready: boolean; schedule: TutorialPrayer[]; row: RefObject<View | null>;
  scroll: RefObject<ScrollView | null>; scrollOffset: RefObject<number>; rowWidth: number;
}) {
  const { user, modal, setModal, checking, showIntro, settings,
    checkinTutorialRequest, setCheckinTutorialRequest } = useApp();
  const userId: string | undefined = user?.user_id;
  const [stored, setStored] = useState<{ userId: string; seen: boolean } | null>(null);
  const [active, setActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    // Android permission dialogs/notification shade can blur without a background transition.
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', () => setActive(false)) : null;
    const focus = Platform.OS === 'android' ? AppState.addEventListener('focus', () => setActive(AppState.currentState === 'active')) : null;
    return () => { subscription.remove(); blur?.remove(); focus?.remove(); };
  }, []);
  useEffect(() => {
    if (!userId) return;
    let disposed = false;
    void storage.getItem<boolean>(prayerTutorialKey(userId), false).then(seen => {
      if (!disposed) setStored({ userId, seen: seen === true });
    });
    return () => { disposed = true; };
  }, [userId]);
  useEffect(() => {
    if (!userId || modal?.type !== PRAYER_TUTORIAL_MODAL || modal.userId !== userId) return;
    openedFor.current = userId;
    setCheckinTutorialRequest((request: any) => request?.userId === userId ? null : request);
  }, [modal, setCheckinTutorialRequest, userId]);

  const replay = checkinTutorialRequest?.userId === userId;
  const eligible = replay || (stored?.userId === userId && !stored?.seen);
  useEffect(() => {
    if (!eligible || !ready || !active || !userId || modal || checking || showIntro
      || !settings?.onboarded || rowWidth <= 0 || !isTutorialScheduleReady(schedule)) return;
    if (!replay && openedFor.current === userId) return;
    let disposed = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const show = () => row.current?.measureInWindow((x, y, width, height) => {
      if (disposed || width <= 0 || height <= 0) return;
      // Atomic modal update avoids replacing an alarm/blocker that arrived during measurement.
      setModal((current: any) => current || { type: PRAYER_TUTORIAL_MODAL, userId,
        prayers: schedule, anchor: { x, y, width, height } });
    });
    const timer = setTimeout(() => {
      // Scroll only when needed. Measuring again avoids using stale scroll/entrance coordinates.
      row.current?.measureInWindow((_x, y, _width, height) => {
        if (disposed) return;
        scroll.current?.getNativeScrollRef()?.measureInWindow((_sx, sy, _sw, sh) => {
          if (disposed) return;
          if (y < sy + 12 || y + height > sy + sh - 12) {
            scroll.current?.scrollTo({ y: Math.max(0, scrollOffset.current + y - sy - 24), animated: false });
            settleTimer = setTimeout(show, 160);
          } else show();
        });
      });
    }, 650); // Home's entrance animation takes 500 ms.
    return () => { disposed = true; clearTimeout(timer); if (settleTimer) clearTimeout(settleTimer); };
  }, [active, checking, eligible, modal, ready, replay, row, rowWidth, schedule, scroll, scrollOffset,
    setModal, settings?.onboarded, showIntro, userId]);
}
