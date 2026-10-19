// Regression tests for the Reader's audio lifecycle; no device, network or account writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const filename = path.join(root, 'src/screens/Quran.tsx');
const compiled = ts.transpileModule(
  `${readFileSync(filename, 'utf8')}\nexport { ReaderContent as TestReader };`,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } },
).outputText;

function find(tree, id) {
  if (!tree || typeof tree !== 'object') return;
  if (tree.props?.testID === id) return tree;
  for (const child of [tree.props?.children].flat(Infinity)) {
    const result = find(child, id);
    if (result) return result;
  }
}

function readerHarness({ audioFull = { '01': 'https://example.invalid/one.mp3', '05': 'https://example.invalid/five.mp3' }, width = 360 } = {}) {
  const slots = [], effects = [], pending = [], calls = [], settingsUpdates = [];
  let cursor = 0, effectCursor = 0, released = false, playing = false, currentTime = 0;
  let tree;
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useMemo: fn => fn(),
    useEffect(fn, deps) {
      const index = effectCursor++;
      const previous = effects[index];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        pending.push(() => { previous?.cleanup?.(); effects[index] = { deps, cleanup: fn() }; });
      }
    },
  };
  const checkAlive = () => {
    if (released) { calls.push('use-after-release'); throw new Error('Cannot use shared object that was already released'); }
  };
  const player = {
    pause() { checkAlive(); playing = false; calls.push('pause'); },
    replace(url) { checkAlive(); playing = false; currentTime = 0; calls.push(['replace', url]); },
    play() { checkAlive(); playing = true; calls.push('play'); },
    async seekTo(time) { checkAlive(); currentTime = time; calls.push(['seek', time]); },
    release() { checkAlive(); released = true; playing = false; calls.push('release'); },
  };
  const settings = { last_surah: 1, last_verse: 1, quran_qari_id: '05', quran_font_size: 'medium', translation: true, latin: true };
  const element = (type, props) => ({ type, props });
  const ui = Object.fromEntries(['Badge', 'Card', 'Icon', 'Page', 'Paper', 'Status', 'T', 'Tap'].map(name => [name, name]));
  const mocks = {
    react,
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': { FlatList: 'FlatList', ScrollView: 'ScrollView', Switch: 'Switch', TextInput: 'TextInput', View: 'View', useWindowDimensions: () => ({ width }) },
    '@react-native-community/slider': 'Slider',
    '@tanstack/react-query': { useQuery: () => ({ data: [] }), useQueryClient: () => ({}) },
    'expo-linear-gradient': { LinearGradient: 'LinearGradient' },
    'expo-audio': {
      useAudioPlayer(source) {
        assert.equal(source, null);
        // Expo's hook registers resource release BEFORE the caller's own effects.
        react.useEffect(() => () => player.release(), []);
        return player;
      },
      useAudioPlayerStatus: () => ({ playing, currentTime, duration: 60, error: null }),
    },
    '@/src/AppContext': { useApp: () => ({ settings, surah: 1, readerVerse: undefined,
      user: { user_id: 'reader-regression' }, notify: () => {}, setModal: () => {}, go: () => {},
      updateReadingProgress: () => {}, updateSettings: async patch => { settingsUpdates.push(patch); Object.assign(settings, patch); } }) },
    '@/src/pro': { hasPro: () => false },
    '@/src/ambient': { useAmbient: () => ({ active: [] }) },
    '@/src/api': {},
    '@/src/theme': { fontFor: () => 'font', makeStyles: fn => () => fn({}), useTheme: () => ({ colors: {} }) },
    '@/src/components/ui': ui,
    '@/src/i18n': { useI18n: () => ({ lang: 'id' }) },
    '@/src/screenText': { screenText: () => ({ quran: { ayatBadge: count => `${count} ayat` } }) },
    '@/src/quranOffline': {},
    '@/src/tab-swipe': { TabSwipeNativeControl: 'TabSwipeNativeControl' },
  };
  const module = { exports: {} };
  vm.runInThisContext(`(function(require,module,exports){${compiled}\n})`, { filename })(name => {
    if (name in mocks) return mocks[name];
    throw new Error(`Unexpected dependency: ${name}`);
  }, module, module.exports);
  const data = { audioFull, ayat: [{ nomorAyat: 1, teksArab: 'بسم الله', teksLatin: '', teksIndonesia: '' }] };
  const render = () => {
    cursor = 0; effectCursor = 0;
    tree = module.exports.TestReader({ data });
    while (pending.length) pending.shift()();
    return tree;
  };
  render();
  return { calls, settingsUpdates, render, player,
    get: id => find(tree, id), isPlaying: () => playing,
    unmount: () => { for (const effect of effects) effect.cleanup?.(); },
  };
}

test('back from a surah never calls pause after Expo releases its player, even without playback', () => {
  const h = readerHarness();
  assert.doesNotThrow(() => h.unmount());
  assert.equal(h.calls.filter(call => call === 'release').length, 1);
  assert.ok(!h.calls.includes('use-after-release'));
});

test('leaving while murottal is playing stops playback through the hook-owned release', () => {
  const h = readerHarness();
  h.get('reader-audio-button').props.onPress();
  assert.equal(h.isPlaying(), true);
  assert.doesNotThrow(() => h.unmount());
  assert.equal(h.isPlaying(), false);
  assert.equal(h.calls.at(-1), 'release');
});

test('play/pause remains usable before navigating back', () => {
  const h = readerHarness();
  h.get('reader-audio-button').props.onPress();
  h.render();
  h.get('reader-audio-button').props.onPress();
  assert.equal(h.isPlaying(), false);
  assert.doesNotThrow(() => h.unmount());
});

test('changing qari loads the new source without autoplay or a disposed-player cleanup', async () => {
  const h = readerHarness();
  h.get('reader-audio-button').props.onPress();
  h.get('reader-qari-01').props.onPress();
  h.render();
  assert.equal(h.isPlaying(), false);
  assert.deepEqual(h.settingsUpdates, [{ quran_qari_id: '01' }]);
  assert.deepEqual(h.calls.filter(Array.isArray).at(-1), ['replace', 'https://example.invalid/one.mp3']);
  assert.doesNotThrow(() => h.unmount());
});

test('offline/text-only surahs can also be opened and closed safely', () => {
  const h = readerHarness({ audioFull: {} });
  assert.ok(h.get('reader-verse-list'));
  assert.equal(h.get('reader-audio-seek'), undefined);
  assert.doesNotThrow(() => h.unmount());
});

test('seek completes before leaving without changing audio ownership', async () => {
  const h = readerHarness();
  h.get('reader-audio-seek').props.onSlidingComplete(15);
  await Promise.resolve();
  assert.ok(h.calls.some(call => Array.isArray(call) && call[0] === 'seek' && call[1] === 15));
  assert.doesNotThrow(() => h.unmount());
});

test('twenty consecutive open/back cycles release each player once without a render crash', () => {
  for (let i = 0; i < 20; i++) {
    const h = readerHarness({ width: i % 2 ? 320 : 600 });
    if (i % 3 === 0) h.get('reader-audio-button').props.onPress();
    assert.doesNotThrow(() => h.unmount());
    assert.equal(h.calls.filter(call => call === 'release').length, 1);
    assert.ok(!h.calls.includes('use-after-release'));
  }
});
