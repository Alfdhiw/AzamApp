/** Local-only tutorial state. This module deliberately has no check-in/API bridge. */
export const PRAYER_TUTORIAL_VERSION = 1;
export const PRAYER_TUTORIAL_MODAL = 'prayer-checkin-tutorial';
export const TUTORIAL_PRAYERS = ['Subuh', 'Zuhur', 'Asar', 'Magrib', 'Isya'] as const;

export type TutorialPrayer = { name: string; time: string };
export type TutorialRect = { x: number; y: number; width: number; height: number };
export type TutorialState = { step: 1 | 2; checked: string[] };
export const initialTutorialState: TutorialState = { step: 1, checked: [] };

export function prayerTutorialKey(userId: string) {
  return `prayer-checkin-guide:v${PRAYER_TUTORIAL_VERSION}:${encodeURIComponent(userId)}`;
}

export function isTutorialScheduleReady(prayers: TutorialPrayer[]) {
  return prayers.length === 5 && TUTORIAL_PRAYERS.every(name =>
    prayers.some(p => p.name === name && /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)));
}

export function toggleTutorialPrayer(state: TutorialState, name: string): TutorialState {
  if (!TUTORIAL_PRAYERS.includes(name as typeof TUTORIAL_PRAYERS[number])) return state;
  return { step: 2, checked: state.checked.includes(name)
    ? state.checked.filter(item => item !== name) : [...state.checked, name] };
}

/** Fits both the highlighted row and scrollable explanation within the modal. */
export function tutorialLayout(width: number, height: number, anchor: TutorialRect,
  topInset = 0, bottomInset = 0, fontScale = 1) {
  const margin = 16;
  const top = Math.max(margin, topInset + 8);
  const bottom = height - Math.max(margin, bottomInset + 8);
  const usable = Math.max(1, bottom - top);
  const panelHeight = Math.min(292 * Math.min(2, Math.max(1, fontScale)), usable * 0.68);
  const maxRowHeight = Math.max(1, usable - panelHeight - 24);
  const maxWidth = Math.max(1, Math.min(516, width - margin * 2));
  const rowWidth = Math.min(Math.max(1, anchor.width), maxWidth, Math.max(1, (maxRowHeight - 8) * (448 / 600) * 5));
  const gap = Math.min(6, rowWidth * 0.012);
  const cardSize = Math.max(1, Math.min(112, Math.floor((rowWidth - gap * 4) / 5)));
  const rowHeight = cardSize / (448 / 600) + 8;
  const rowX = Math.max(margin, Math.min(anchor.x + (anchor.width - rowWidth) / 2, width - margin - rowWidth));
  const rowY = Math.max(top, Math.min(anchor.y, bottom - rowHeight));
  const below = bottom - rowY - rowHeight - 16;
  const above = rowY - top - 16;
  const placement = below >= panelHeight ? 'below' : above >= panelHeight ? 'above' : 'stacked';
  const fittedY = placement === 'stacked' ? top + (usable - rowHeight - panelHeight - 24) / 2 : rowY;
  const panelY = placement === 'above' ? fittedY - panelHeight - 16 : fittedY + rowHeight + 16;
  const panelWidth = Math.min(480, maxWidth);
  return { row: { x: rowX, y: fittedY, width: rowWidth, height: rowHeight }, gap, cardSize,
    panel: { x: (width - panelWidth) / 2, y: panelY, width: panelWidth, height: panelHeight },
    arrowUp: placement !== 'above' };
}
