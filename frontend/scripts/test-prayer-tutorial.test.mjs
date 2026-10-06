// Local-only regression tests: no real user, prayer record, or native unlock is touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function loadTs(relative, mocks = {}, globals = {}) {
  const file = path.join(root, relative);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} };
  const requireMock = name => {
    if (name in mocks) return mocks[name];
    throw new Error(`Unexpected dependency: ${name}`);
  };
  const names = Object.keys(globals);
  vm.runInThisContext(`(function(require,module,exports${names.map(name => `,${name}`).join('')}){${code}\n})`,
    { filename: file })(requireMock, module, module.exports, ...Object.values(globals));
  return module.exports;
}
const tutorial = loadTs('src/prayer-checkin-tutorial.ts');
const text = loadTs('src/prayerTutorialText.ts');
const schedule = tutorial.TUTORIAL_PRAYERS.map(name => ({ name, time: '12:00' }));

test('seen flag is versioned and separated by account, including guest accounts', () => {
  const keys = ['guest-1', 'google-1', 'google:1', 'google%3A1', 'أحمد'].map(tutorial.prayerTutorialKey);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.every(key => key.startsWith('prayer-checkin-guide:v1:')));
});
test('waits for all five valid prayer times, not partial/loading data', () => {
  assert.equal(tutorial.isTutorialScheduleReady(schedule), true);
  for (const bad of [[], schedule.slice(0, 4), schedule.map(p => ({ ...p, time: '25:61' })),
    schedule.map(p => ({ ...p, name: 'Asar' }))]) {
    assert.equal(tutorial.isTutorialScheduleReady(bad), false);
  }
});
test('example check-in and undo change only isolated tutorial state', () => {
  const original = structuredClone(tutorial.initialTutorialState);
  const done = tutorial.toggleTutorialPrayer(original, 'Asar');
  assert.deepEqual(done, { step: 2, checked: ['Asar'] });
  assert.deepEqual(original, { step: 1, checked: [] });
  assert.deepEqual(tutorial.toggleTutorialPrayer(done, 'Asar'), { step: 2, checked: [] });
  assert.equal(tutorial.toggleTutorialPrayer(done, 'invalid'), done);
});

for (const [width, height, fontScale] of [[320, 480, 1], [360, 640, 1], [390, 844, 1],
  [430, 932, 1], [768, 1024, 1], [640, 360, 1], [320, 480, 2], [360, 640, 3]]) {
  test(`row, text panel and five cards fit ${width}x${height}, font scale ${fontScale}`, () => {
    for (const y of [-20, 100, height / 2, height + 50]) {
      const { row, panel, gap, cardSize } = tutorial.tutorialLayout(width, height,
        { x: 22, y, width: Math.min(width, 560) - 44, height: 100 }, 24, 24, fontScale);
      for (const rect of [row, panel]) {
        assert.ok(rect.x >= 0 && rect.y >= 24);
        assert.ok(rect.x + rect.width <= width);
        assert.ok(rect.y + rect.height <= height - 24);
      }
      assert.ok(cardSize * 5 + gap * 4 <= row.width);
      assert.ok(row.y + row.height <= panel.y || panel.y + panel.height <= row.y);
    }
  });
}

// Render the real TSX into a lightweight element tree, with mocked platform-only bridges.
function componentHarness(width = 360, height = 640, lang = 'id') {
  let state = tutorial.initialTutorialState;
  const writes = [];
  const effects = [];
  const element = (type, props) => ({ type, props });
  const { PrayerCheckinTutorial } = loadTs('src/components/PrayerCheckinTutorial.tsx', {
    react: {
      useEffect: callback => effects.push(callback), useRef: () => ({ current: null }),
      useState: initial => [initial, () => {}],
      useReducer: reducer => [state, action => { state = reducer(state, action); }],
    },
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': { Modal: 'Modal', ScrollView: 'ScrollView', View: 'View',
      StyleSheet: { create: value => value }, I18nManager: { isRTL: false },
      useWindowDimensions: () => ({ width, height, fontScale: 1 }) },
    'react-native-gesture-handler': { GestureHandlerRootView: 'GestureHandlerRootView' },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 24, bottom: 24 }) },
    '@/src/i18n': { useI18n: () => ({ lang, prayer: name => name }) },
    '@/src/theme': { useTheme: () => ({ colors: {} }) },
    '@/src/utils/storage': { storage: { setItem: async (...args) => { writes.push(args); return true; } } },
    '@/src/prayer-checkin-tutorial': tutorial,
    '@/src/prayerTutorialText': text,
    './PrayerCheckinCard': { PrayerCheckinCard: 'PrayerCheckinCard' },
    './ui': { Button: 'Button', Icon: 'Icon', T: 'T', Tap: 'Tap' },
  });
  let closes = 0;
  const props = { userId: 'guest-1', prayers: schedule,
    anchor: { x: 22, y: 350, width: width - 44, height: 90 }, onClose: () => closes++ };
  const render = () => PrayerCheckinTutorial(props);
  return { render, writes, effects, get closes() { return closes; } };
}
function find(tree, id) {
  if (!tree || typeof tree !== 'object') return undefined;
  if (tree.props?.testID === id) return tree;
  for (const child of [tree.props?.children].flat(Infinity)) {
    const match = find(child, id);
    if (match) return match;
  }
}
test('tapping the practice card updates checked state, then supports undo and finish', () => {
  const harness = componentHarness();
  let tree = harness.render();
  assert.equal(find(tree, 'tutorial-prayer-asar').props.done, false);
  find(tree, 'tutorial-prayer-asar').props.onPress();
  tree = harness.render();
  assert.equal(find(tree, 'tutorial-prayer-asar').props.done, true);
  assert.ok(find(tree, 'tutorial-finish-button'));
  find(tree, 'tutorial-prayer-asar').props.onPress();
  tree = harness.render();
  assert.equal(find(tree, 'tutorial-prayer-asar').props.done, false);
  find(tree, 'tutorial-finish-button').props.onPress();
  assert.equal(harness.closes, 1);
});
test('skip and Android back dismiss the guide without changing example records', () => {
  const harness = componentHarness();
  const tree = harness.render();
  find(tree, 'tutorial-skip-button').props.onPress();
  tree.props.onRequestClose();
  assert.equal(harness.closes, 2);
  assert.equal(find(harness.render(), 'tutorial-prayer-asar').props.done, false);
});
test('accessible alternative advances to step two; effects write only the local guide flag', () => {
  const harness = componentHarness();
  const tree = harness.render();
  harness.effects.forEach(callback => callback());
  assert.deepEqual(harness.writes, [[tutorial.prayerTutorialKey('guest-1'), true]]);
  find(tree, 'tutorial-try-button').props.onPress();
  assert.ok(find(harness.render(), 'tutorial-finish-button'));
});
test('all app languages include the unsaved-example warning, skip, finish and replay labels', () => {
  for (const lang of ['id', 'en', 'ms', 'ar']) {
    const tx = text.prayerTutorialText(lang);
    assert.deepEqual(Object.keys(tx), Object.keys(text.prayerTutorialText('id')));
    assert.ok(Object.values(tx).every(value => typeof value === 'string' && value.length > 0));
    assert.equal(find(componentHarness(360, 640, lang).render(), 'tutorial-skip-button').props.children.props.children, tx.skip);
  }
});

// Deterministic hook lifecycle + timers to test races without sleeping or talking to a device.
function hookHarness({ seen = false, active = true, platform = 'web' } = {}) {
  const slots = [];
  const effects = [];
  const timers = new Map();
  let cursor = 0;
  let timerId = 0;
  let dirty = true;
  const appStateListeners = new Map();
  const appState = { currentState: active ? 'active' : 'background',
    addEventListener: (name, cb) => { appStateListeners.set(name, cb); return { remove: () => appStateListeners.delete(name) }; } };
  const scrolls = [];
  let rowY = 350;
  const context = { user: { user_id: 'guest-1' }, modal: null, checking: false, showIntro: false,
    settings: { onboarded: true }, checkinTutorialRequest: null,
    setModal: value => { context.modal = typeof value === 'function' ? value(context.modal) : value; dirty = true; },
    setCheckinTutorialRequest: value => {
      const next = typeof value === 'function' ? value(context.checkinTutorialRequest) : value;
      if (next !== context.checkinTutorialRequest) { context.checkinTutorialRequest = next; dirty = true; }
    },
  };
  const props = { ready: true, schedule, rowWidth: 276, scrollOffset: { current: 0 },
    row: { current: { measureInWindow: cb => cb(22, rowY, 276, 90) } },
    scroll: { current: { getNativeScrollRef: () => ({ measureInWindow: cb => cb(0, 72, 320, 400) }),
      scrollTo: value => { scrolls.push(value); rowY = 96; } } } };
  const React = {
    useState: initial => {
      const index = cursor++;
      if (!slots[index]) slots[index] = { value: initial, setter: value => {
        const next = typeof value === 'function' ? value(slots[index].value) : value;
        if (next !== slots[index].value) { slots[index].value = next; dirty = true; }
      } };
      return [slots[index].value, slots[index].setter];
    },
    useRef: initial => { const index = cursor++; return slots[index] ||= { current: initial }; },
    useEffect: (callback, deps) => {
      const index = cursor++;
      const prior = slots[index];
      if (!prior || deps.some((dep, i) => !Object.is(dep, prior.deps[i]))) {
        slots[index] = { deps, cleanup: prior?.cleanup };
        effects.push(() => { slots[index].cleanup?.(); slots[index].cleanup = callback(); });
      }
    },
  };
  const { usePrayerCheckinTutorial } = loadTs('src/usePrayerCheckinTutorial.ts', {
    react: React,
    'react-native': { Platform: { OS: platform }, AppState: appState },
    './AppContext': { useApp: () => context },
    './prayer-checkin-tutorial': tutorial,
    './utils/storage': { storage: { getItem: async () => seen } },
  }, { setTimeout: callback => { const id = ++timerId; timers.set(id, callback); return id; },
    clearTimeout: id => timers.delete(id) });
  const settle = async () => {
    dirty = true;
    for (let i = 0; i < 12 && dirty; i++) {
      dirty = false; cursor = 0;
      // eslint-disable-next-line react-hooks/rules-of-hooks -- Emulate separate renders with the mocked hook lifecycle, not real React hooks.
      usePrayerCheckinTutorial(props);
      effects.splice(0).forEach(callback => callback());
      await Promise.resolve();
    }
    assert.equal(dirty, false, 'hook must settle without an effect/render loop');
  };
  const runTimers = () => {
    const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback());
  };
  return { context, props, settle, runTimers, timers, scrolls,
    background: () => { appState.currentState = 'background'; appStateListeners.get('change')('background'); },
    foreground: () => { appState.currentState = 'active'; appStateListeners.get('change')('active'); },
    blur: () => appStateListeners.get('blur')(), focus: () => appStateListeners.get('focus')(),
    moveRowOffscreen: () => { rowY = 600; } };
}

test('first-run guide opens once, and closing it never creates real check-ins', async () => {
  const harness = hookHarness();
  await harness.settle(); harness.runTimers(); await harness.settle();
  assert.equal(harness.context.modal?.type, tutorial.PRAYER_TUTORIAL_MODAL);
  harness.context.modal = null;
  await harness.settle(); harness.runTimers();
  assert.equal(harness.context.modal, null);
});
test('seen accounts do not get automatic replay; Settings can request replay and consume it', async () => {
  const harness = hookHarness({ seen: true });
  await harness.settle(); harness.runTimers();
  assert.equal(harness.context.modal, null);
  harness.context.checkinTutorialRequest = { userId: 'guest-1' };
  await harness.settle(); harness.runTimers(); await harness.settle();
  assert.equal(harness.context.modal?.type, tutorial.PRAYER_TUTORIAL_MODAL);
  assert.equal(harness.context.checkinTutorialRequest, null);
});
test('tutorial waits for onboarding, permission guide, ready schedule and foreground', async () => {
  const harness = hookHarness();
  for (const patch of [{ showIntro: true }, { checking: true }, { modal: { type: 'info' } },
    { settings: { onboarded: false } }]) {
    Object.assign(harness.context, { showIntro: false, checking: false, modal: null, settings: { onboarded: true } }, patch);
    await harness.settle(); assert.equal(harness.timers.size, 0);
  }
  Object.assign(harness.context, { modal: null, settings: { onboarded: true } });
  harness.props.ready = false;
  await harness.settle(); assert.equal(harness.timers.size, 0);
  harness.props.ready = true; harness.props.schedule = [];
  await harness.settle(); assert.equal(harness.timers.size, 0);
  harness.props.schedule = schedule;
  harness.background(); await harness.settle(); assert.equal(harness.timers.size, 0);
  harness.foreground(); await harness.settle(); harness.runTimers();
  assert.equal(harness.context.modal?.type, tutorial.PRAYER_TUTORIAL_MODAL);
});
test('alarm/blocker arriving during measurement is not overwritten by the tutorial', async () => {
  const harness = hookHarness();
  await harness.settle();
  const blocker = { type: 'blocker', prayer: 'Asar' };
  harness.context.modal = blocker; // A new event arrives before the old effect has cleaned up.
  harness.runTimers();
  assert.equal(harness.context.modal, blocker);
});
test('scrolls to offscreen icons and uses fresh coordinates after scrolling', async () => {
  const harness = hookHarness();
  harness.moveRowOffscreen();
  await harness.settle(); harness.runTimers(); harness.runTimers();
  assert.equal(harness.scrolls.length, 1);
  assert.equal(harness.context.modal?.anchor.y, 96);
});
test('an account switch cancels pending measurements and isolates a replay request', async () => {
  const harness = hookHarness({ seen: true });
  harness.context.checkinTutorialRequest = { userId: 'guest-1' };
  await harness.settle();
  harness.context.user = { user_id: 'google-2' };
  await harness.settle(); harness.runTimers();
  assert.equal(harness.context.modal, null);
});
test('Android permission-dialog blur pauses the tutorial even while the app is active', async () => {
  const harness = hookHarness({ platform: 'android' });
  await harness.settle();
  harness.blur(); await harness.settle(); harness.runTimers();
  assert.equal(harness.context.modal, null);
  harness.focus(); await harness.settle(); harness.runTimers();
  assert.equal(harness.context.modal?.type, tutorial.PRAYER_TUTORIAL_MODAL);
});
