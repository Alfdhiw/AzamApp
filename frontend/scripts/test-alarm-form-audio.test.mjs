import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, mocks, extra = '', globals = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source + extra, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} };
  const scope = vm.createContext({ ...globals, console, Promise, URL });
  vm.runInContext(`(function(require,module,exports){${code}\n})`, scope, { filename: path })(name => {
    if (name in mocks) return mocks[name];
    throw new Error(`Unexpected dependency: ${name}`);
  }, module, module.exports);
  return module.exports;
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function flush() { for (let i = 0; i < 40; i++) await Promise.resolve(); }
function find(node, id) {
  if (Array.isArray(node)) { for (const child of node) { const result = find(child, id); if (result) return result; } }
  else if (node && typeof node === 'object') {
    if (node.props?.testID === id) return node;
    return find(node.props?.children, id);
  }
}
const cache = 'file:///private/cache/';
const documents = 'file:///private/documents/';
const draft = number => `${cache}Audio/recording-test-${number}.m4a`;
const stored = (id = 'one') => ({ id, name: `Audio ${id}`, uri: `${documents}${id}.m4a`, created_at: '', updated_at: '' });

function audioStore(initial = []) {
  const values = new Map([['alarm-custom-audio-library:user-a', structuredClone(initial)]]);
  const deleted = [], copied = [];
  const state = { failWrite: false, failCopy: false, copyGate: null };
  const storage = {
    async getItem(key, fallback) { return structuredClone(values.has(key) ? values.get(key) : fallback); },
    async setItem(key, value) {
      if (state.failWrite) return false;
      values.set(key, structuredClone(value)); return true;
    },
  };
  const api = load('../src/custom-alarm-audio.ts', {
    './utils/storage': { storage },
    'expo-file-system/legacy': {
      cacheDirectory: cache, documentDirectory: documents,
      makeDirectoryAsync: async () => {},
      copyAsync: async options => { copied.push(options); if (state.failCopy) throw new Error('Disk full'); if (state.copyGate) await state.copyGate.promise; },
      deleteAsync: async uri => { deleted.push(uri); },
    },
  });
  return { api, values, deleted, copied, state };
}

function harness({ library = [], assigned = null, web = false } = {}) {
  const store = audioStore(library);
  if (assigned) store.values.set('alarm-custom-audio-assignment:user-a', { alarm: assigned });
  const calls = [], messages = [], states = [], effects = [], layouts = [], timers = new Map(), intervals = new Map();
  const gates = { permission: null, prepare: null, stop: null, speech: null, seek: null, save: null, refetch: null };
  let cursor = 0, effectCursor = 0, layoutCursor = 0, timerId = 0, tree, mounted = true;
  let recording = false, recorderReleased = false, playerReleased = false, playing = false, uri = null, fileNumber = 0;
  let didJustFinish = false, speechActive = false, failStopWhileRecording = false;
  const pending = [], pendingLayouts = [];
  const changed = (old, deps) => !old || deps.some((value, i) => !Object.is(value, old.deps[i]));
  const register = (list, queue, index, fn, deps) => {
    if (changed(list[index], deps)) queue.push({ index, fn, deps });
  };
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [states[i], value => {
        assert.equal(mounted, true, 'State updated after form unmount');
        states[i] = typeof value === 'function' ? value(states[i]) : value;
      }];
    },
    useRef(initial) { const i = cursor++; if (!(i in states)) states[i] = { current: initial }; return states[i]; },
    useEffect(fn, deps) { register(effects, pending, effectCursor++, fn, deps); },
    useLayoutEffect(fn, deps) { register(layouts, pendingLayouts, layoutCursor++, fn, deps); },
  };
  const checkRecorder = () => { if (recorderReleased) { calls.push('released-recorder-access'); throw new Error('ERR_USING_RELEASED_SHARED_OBJECT'); } };
  const checkPlayer = () => { if (playerReleased) { calls.push('released-player-access'); throw new Error('ERR_USING_RELEASED_SHARED_OBJECT'); } };
  const recorder = {
    get isRecording() { checkRecorder(); return recording; },
    get uri() { checkRecorder(); return uri; },
    async prepareToRecordAsync() {
      checkRecorder(); calls.push('prepare');
      if (gates.prepare) await gates.prepare.promise;
      uri = draft(++fileNumber);
    },
    record() { checkRecorder(); calls.push('record'); recording = true; },
    async stop() {
      checkRecorder(); calls.push('stop-recording');
      if (failStopWhileRecording) throw new Error('Recorder busy');
      recording = false;
      if (gates.stop) await gates.stop.promise;
    },
  };
  const player = {
    pause() { checkPlayer(); playing = false; calls.push('pause'); },
    replace(source) { checkPlayer(); playing = false; calls.push(['replace', source]); },
    play() { checkPlayer(); playing = true; calls.push('play'); },
    async seekTo(time) { checkPlayer(); calls.push(['seek', time]); if (gates.seek) await gates.seek.promise; },
  };
  const speech = {
    async speakDzikir(value) { calls.push(['speak', value]); speechActive = true; if (gates.speech) return gates.speech.promise; return true; },
    async stopDzikir() { calls.push('stop-speech'); speechActive = false; if (gates.stopSpeech) await gates.stopSpeech.promise; return true; },
    async getDzikirSpeechStatus() { return { active: speechActive }; },
  };
  const clock = {
    setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval(fn) { const id = ++timerId; intervals.set(id, fn); return id; },
    clearInterval(id) { intervals.delete(id); },
  };
  const session = load('../src/alarm-audio-session.ts', {
    './custom-alarm-audio': store.api, './dzikir-audio': speech,
  }, '', clock);
  const element = (type, props, key) => ({ type, props, key });
  const app = {
    user: { user_id: 'user-a' }, modal: { alarm: assigned ? { id: 'alarm', time: '04:30' } : undefined },
    async saveAlarm(value) { calls.push(['save-alarm', value]); if (gates.save) await gates.save.promise; return { id: 'saved-alarm' }; },
    setModal: value => { assert.equal(mounted, true); calls.push(['modal', value]); },
    notify: message => { assert.equal(mounted, true); messages.push(message); },
    alarms: { async refetch() { if (gates.refetch) await gates.refetch.promise; } },
  };
  const styles = () => new Proxy({}, { get: () => ({}) });
  const form = load('../src/components/FormSheets.tsx', {
    react, 'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': { Platform: { OS: web ? 'web' : 'android' }, ScrollView: 'ScrollView', TextInput: 'TextInput', View: 'View' },
    'expo-location': {},
    'expo-audio': {
      RecordingPresets: { LOW_QUALITY: {} },
      async requestRecordingPermissionsAsync() { calls.push('permission'); return gates.permission ? gates.permission.promise : { granted: true }; },
      useAudioRecorder(options) {
        assert.equal(options.directory, 'cache');
        react.useEffect(() => () => { if (!web) { recorderReleased = true; recording = false; calls.push('release-recorder'); } }, []);
        return recorder;
      },
      useAudioRecorderState: () => ({ isRecording: recording, durationMillis: 1000 }),
      useAudioPlayer(source) {
        assert.equal(source, null, 'Player must not be recreated on selection changes');
        react.useEffect(() => () => { playerReleased = true; playing = false; calls.push('release-player'); }, []);
        return player;
      },
      useAudioPlayerStatus: () => ({ playing, didJustFinish }),
    },
    '@/src/AppContext': { useApp: () => app }, '@/src/api': {},
    '@/src/theme': { makeStyles: () => styles, useTheme: () => ({ colors: {} }) },
    '@/src/permissions': {},
    '@/src/alarms': { nextFire: () => new Date('2030-01-01'), localDay: date => date.toISOString().slice(0, 10),
      describeRepeat: () => 'Sekali', showTime: value => value, untilText: () => '1 hari', DAY_SHORT: ['M', 'S', 'S', 'R', 'K', 'J', 'S'] },
    '@/src/dzikir-audio': speech, './PrayerNotifications': {},
    './ui': Object.fromEntries(['Button', 'Card', 'Icon', 'T', 'Tap'].map(name => [name, name])),
    '@/src/blocker': {}, './AccessibilityPermissionGuide': {}, './InstalledAppPicker': {},
    '@/src/custom-alarm-audio': store.api, '@/src/alarm-audio-session': session,
  }, '\nexport { AlarmFormContent as TestAlarmFormContent };', clock);
  const flushEffects = (list, queue) => {
    for (const { index } of queue) list[index]?.cleanup?.();
    for (const { index, fn, deps } of queue) list[index] = { deps, cleanup: fn() };
    queue.length = 0;
  };
  const render = () => {
    cursor = effectCursor = layoutCursor = 0;
    tree = form.TestAlarmFormContent();
    flushEffects(layouts, pendingLayouts); flushEffects(effects, pending);
    return tree;
  };
  const unmount = () => {
    mounted = false;
    // React layout teardown precedes passive Expo shared-object disposal.
    for (const effect of layouts) effect.cleanup?.();
    for (const effect of effects) effect.cleanup?.();
  };
  render();
  return { store, calls, messages, gates, timers, intervals, render, unmount, app,
    get: id => find(tree, id), isRecording: () => recording,
    setFinished: value => { didJustFinish = value; },
    failStop: value => { failStopWhileRecording = value; },
    async ready() { await flush(); render(); },
    async press(id) { const node = find(tree, id); assert.ok(node, `Missing ${id}`); await node.props.onPress(); await flush(); render(); },
    name(value) { find(tree, 'alarm-custom-audio-name-input').props.onChangeText(value); render(); },
    select(id) { find(tree, `alarm-custom-audio-${id}`).props.onPress(); render(); },
    wrapper: () => form.AlarmFormSheet(),
  };
}

test('closing the form leaves shared-object disposal to Expo without accessing a released object', async () => {
  const h = harness(); await h.ready();
  assert.doesNotThrow(h.unmount); await flush();
  assert.ok(h.calls.includes('release-recorder')); assert.ok(h.calls.includes('release-player'));
  assert.ok(h.calls.includes('stop-speech'));
  assert.ok(!h.calls.some(value => typeof value === 'string' && value.startsWith('released-')));
});

test('switching custom audio loads the selected URI without stopping or releasing the recorder', async () => {
  const h = harness({ library: [stored('one'), stored('two')] }); await h.ready();
  h.select('one'); h.select('two');
  assert.equal(h.calls.filter(value => value === 'stop-recording').length, 0);
  assert.equal(h.calls.filter(value => value === 'release-recorder').length, 0);
  assert.equal(h.calls.filter(Array.isArray).at(-1)[1], stored('two').uri);
  h.unmount(); await flush();
});

test('a late custom preview does not play after closing the form', async () => {
  const h = harness({ library: [stored()], assigned: 'one' }); await h.ready();
  h.gates.stopSpeech = deferred();
  h.get('alarm-custom-audio-preview-button').props.onPress(); h.unmount();
  h.gates.stopSpeech.resolve(); await flush();
  assert.ok(!h.calls.includes('play')); assert.ok(!h.calls.includes('released-player-access'));
});

test('switching selection during a pending seek cancels stale playback', async () => {
  const h = harness({ library: [stored('one'), stored('two')], assigned: 'one' }); await h.ready();
  h.setFinished(true); h.render(); h.gates.seek = deferred();
  h.get('alarm-custom-audio-preview-button').props.onPress(); await flush();
  assert.ok(h.calls.some(value => Array.isArray(value) && value[0] === 'seek'));
  h.select('two'); h.gates.seek.resolve(); await flush();
  assert.ok(!h.calls.includes('play')); h.unmount(); await flush();
});

test('TTS rejection and a late TTS response are handled without post-unmount updates', async () => {
  const h = harness(); await h.ready(); h.gates.speech = deferred();
  h.get('alarm-dzikir-preview-button').props.onPress(); h.unmount();
  h.gates.speech.reject(new Error('TTS unavailable')); await flush();
  assert.ok(!h.calls.includes('released-player-access'));
});

test('microphone permission resolving after close never prepares or starts recording', async () => {
  const h = harness(); await h.ready(); h.name('Pagi'); h.gates.permission = deferred();
  h.get('alarm-record-dzikir-button').props.onPress(); await flush(); h.unmount();
  h.gates.permission.resolve({ granted: true }); await flush();
  assert.ok(!h.calls.includes('prepare')); assert.ok(!h.calls.includes('record'));
});

test('preparation resolving after unmount never calls the released recorder', async () => {
  const h = harness(); await h.ready(); h.name('Pagi'); h.gates.prepare = deferred();
  h.get('alarm-record-dzikir-button').props.onPress(); await flush(); h.unmount();
  h.gates.prepare.resolve(); await flush();
  assert.ok(!h.calls.includes('record')); assert.ok(!h.calls.includes('released-recorder-access'));
  assert.equal((await h.store.api.listCustomAlarmAudios('user-a')).length, 0);
});

test('changing selections while recording keeps the duration limit and the original recording target', async () => {
  const h = harness({ library: [stored('one'), stored('two')] }); await h.ready(); h.name('Pagi');
  await h.press('alarm-record-dzikir-button'); assert.equal(h.isRecording(), true);
  assert.equal(h.timers.size, 1); h.select('two');
  h.get('alarm-phrase-1').props.onPress(); h.name('Changed');
  assert.equal(h.isRecording(), true); assert.equal(h.timers.size, 1);
  await h.press('alarm-record-dzikir-button');
  const library = await h.store.api.listCustomAlarmAudios('user-a');
  assert.equal(library.length, 3); assert.equal(library.at(-1).name, 'Pagi');
  assert.equal(h.timers.size, 0); h.unmount(); await flush();
});

test('the 30-second timer saves once, clears the name and keeps the new audio selected', async () => {
  const h = harness(); await h.ready(); h.name('Pagi'); await h.press('alarm-record-dzikir-button');
  const timeout = [...h.timers.values()][0]; h.timers.clear(); timeout(); await flush(); h.render();
  const library = await h.store.api.listCustomAlarmAudios('user-a');
  assert.equal(library.length, 1); assert.equal(h.get('alarm-custom-audio-name-input').props.value, '');
  assert.ok(h.get('alarm-custom-audio-preview-button'));
  assert.ok(library[0].uri.startsWith(`${documents}alarm-audio/user-a/`));
  assert.ok(h.store.deleted.includes(draft(1))); assert.ok(!h.store.deleted.includes(library[0].uri));
  h.unmount(); await flush(); assert.ok(!h.store.deleted.includes(library[0].uri));
});

test('closing an active recording discards only its draft, not the saved library audio', async () => {
  const h = harness({ library: [stored()] }); await h.ready(); h.name('Pagi');
  await h.press('alarm-record-dzikir-button'); h.unmount(); await flush();
  assert.ok(h.store.deleted.includes(draft(1))); assert.ok(!h.store.deleted.includes(stored().uri));
  assert.equal(h.timers.size, 0); assert.equal(h.isRecording(), false);
  assert.equal((await h.store.api.listCustomAlarmAudios('user-a')).length, 1);
});

test('stop completing after close skips persistence and never reads a released URI', async () => {
  const h = harness(); await h.ready(); h.name('Pagi'); await h.press('alarm-record-dzikir-button');
  h.gates.stop = deferred(); h.get('alarm-record-dzikir-button').props.onPress(); await flush();
  h.unmount(); h.gates.stop.resolve(); await flush();
  assert.ok(!h.calls.includes('released-recorder-access'));
  assert.equal((await h.store.api.listCustomAlarmAudios('user-a')).length, 0);
  assert.ok(h.store.deleted.includes(draft(1)));
});

test('a failed stop never deletes an active recording and a later stop can be retried', async () => {
  const h = harness(); await h.ready(); h.name('Pagi'); await h.press('alarm-record-dzikir-button');
  h.failStop(true); await h.press('alarm-record-dzikir-button');
  assert.equal(h.isRecording(), true); assert.ok(!h.store.deleted.includes(draft(1)));
  h.failStop(false); await h.press('alarm-record-dzikir-button');
  assert.equal(h.isRecording(), false); assert.equal((await h.store.api.listCustomAlarmAudios('user-a')).length, 1);
  h.unmount(); await flush();
});

test('closing during persistence waits for the copy and keeps the committed recording', async () => {
  const h = harness(); await h.ready(); h.name('Pagi'); await h.press('alarm-record-dzikir-button');
  h.store.state.copyGate = deferred(); h.get('alarm-record-dzikir-button').props.onPress(); await flush();
  h.unmount(); await flush(); assert.ok(!h.store.deleted.includes(draft(1)));
  h.store.state.copyGate.resolve(); await flush();
  const library = await h.store.api.listCustomAlarmAudios('user-a');
  assert.equal(library.length, 1); assert.ok(!h.store.deleted.includes(library[0].uri));
  assert.ok(h.store.deleted.includes(draft(1)));
});

test('failed re-record storage preserves the previous recording and removes only the new files', async () => {
  const h = harness({ library: [stored()], assigned: 'one' }); await h.ready();
  await h.press('alarm-record-dzikir-button'); h.store.state.failWrite = true;
  await h.press('alarm-record-dzikir-button');
  assert.equal((await h.store.api.listCustomAlarmAudios('user-a'))[0].uri, stored().uri);
  assert.ok(!h.store.deleted.includes(stored().uri)); assert.ok(h.store.deleted.includes(draft(1)));
  assert.ok(h.get('alarm-form-error')); h.unmount(); await flush();
});

test('a failed draft copy preserves existing audio and does not add metadata', async () => {
  const h = audioStore([stored()]); h.state.failCopy = true;
  await assert.rejects(h.api.updateCustomAlarmAudio('user-a', 'one', 'New', draft(1)), /Disk full/);
  assert.equal((await h.api.listCustomAlarmAudios('user-a'))[0].uri, stored().uri);
  assert.ok(!h.deleted.includes(stored().uri));
  assert.ok(h.deleted.includes(h.copied[0].to));
});

test('successful re-record deletes the old file only after replacement metadata is committed', async () => {
  const h = audioStore([stored()]);
  const result = await h.api.updateCustomAlarmAudio('user-a', 'one', 'Updated', draft(1));
  assert.equal(result.id, 'one'); assert.equal(result.name, 'Updated');
  assert.equal((await h.api.listCustomAlarmAudios('user-a'))[0].uri, result.uri);
  assert.ok(h.deleted.includes(stored().uri)); assert.ok(!h.deleted.includes(result.uri));
});

test('double recording taps request permission once and never duplicate library entries', async () => {
  const h = harness(); await h.ready(); h.name('Pagi'); h.gates.permission = deferred();
  const press = h.get('alarm-record-dzikir-button').props.onPress;
  press(); press(); await flush(); assert.equal(h.calls.filter(value => value === 'permission').length, 1);
  h.gates.permission.resolve({ granted: true }); await flush(); h.render();
  const stop = h.get('alarm-record-dzikir-button').props.onPress;
  stop(); stop(); await flush();
  assert.equal((await h.store.api.listCustomAlarmAudios('user-a')).length, 1);
  h.unmount(); await flush();
});

test('permission rejection is handled and leaves the recorder unused', async () => {
  const h = harness(); await h.ready(); h.name('Pagi'); h.gates.permission = deferred();
  h.get('alarm-record-dzikir-button').props.onPress(); await flush();
  h.gates.permission.reject(new Error('Permission failed')); await flush(); h.render();
  assert.ok(h.get('alarm-form-error')); assert.ok(!h.calls.includes('prepare'));
  h.unmount(); await flush();
});

test('draft deletion rejects document files, remote URLs, and path traversal', async () => {
  const h = audioStore([stored()]);
  for (const uri of [stored().uri, 'https://example.invalid/audio.m4a', `${cache}Audio/../recording-other.m4a`, `${cache}Audio/recording-../secret`, `${cache}Audio/recording-%2e%2e.m4a`]) {
    await h.api.discardCustomAlarmAudioDraft(uri);
  }
  assert.equal(h.deleted.length, 0);
  await h.api.discardCustomAlarmAudioDraft(draft(1)); assert.deepEqual(h.deleted, [draft(1)]);
});

test('the library limit stays five and saving uses the original user namespace only', async () => {
  const h = audioStore(Array.from({ length: 5 }, (_, i) => stored(`${i}`)));
  await assert.rejects(h.api.createCustomAlarmAudio('user-a', 'Six', draft(1)), /Maksimal 5/);
  await h.api.createCustomAlarmAudio('user-b', 'B', draft(1));
  assert.equal((await h.api.listCustomAlarmAudios('user-a')).length, 5);
  assert.equal((await h.api.listCustomAlarmAudios('user-b')).length, 1);
  assert.ok(h.copied[0].to.startsWith(`${documents}alarm-audio/user-b/`));
});

test('switching account or alarm gives the form a different React lifetime', async () => {
  const h = harness(); await h.ready(); const first = h.wrapper().key;
  h.app.user = { user_id: 'user-b' }; assert.notEqual(h.wrapper().key, first);
  h.app.modal.alarm = { id: 'other-alarm' }; assert.match(h.wrapper().key, /other-alarm/);
  h.unmount(); await flush();
});

test('leaving during preview seek never invokes play on a released player', async () => {
  const h = harness({ library: [stored()], assigned: 'one' }); await h.ready();
  h.setFinished(true); h.render(); h.gates.seek = deferred();
  h.get('alarm-custom-audio-preview-button').props.onPress(); await flush();
  h.unmount(); h.gates.seek.resolve(); await flush();
  assert.ok(!h.calls.includes('play')); assert.ok(!h.calls.includes('released-player-access'));
});

test('leaving during alarm save finishes its assignment but never closes a new form', async () => {
  const h = harness({ library: [stored()], assigned: 'one' }); await h.ready();
  h.gates.save = deferred(); h.get('alarm-save-button').props.onPress();
  await flush(); h.unmount(); h.gates.save.resolve(); await flush();
  assert.equal(h.store.values.get('alarm-custom-audio-assignment:user-a')['saved-alarm'], 'one');
  assert.ok(!h.calls.some(value => Array.isArray(value) && value[0] === 'modal'));
});

test('web cancellation stops active recording while saved blob URIs remain protected', async () => {
  const h = harness({ web: true }); await h.ready(); h.name('Web');
  await h.press('alarm-record-dzikir-button'); h.unmount(); await flush();
  assert.ok(h.calls.includes('stop-recording')); assert.equal(h.isRecording(), false);
  const removed = [], timers = new Map();
  const { createAlarmAudioSession } = load('../src/alarm-audio-session.ts', {
    './custom-alarm-audio': { discardCustomAlarmAudioDraft: async uri => { removed.push(uri); } },
    './dzikir-audio': { stopDzikir: async () => {} },
  }, '', { setTimeout: (fn, id) => { timers.set(id, fn); return id; }, clearTimeout: id => timers.delete(id) });
  const session = createAlarmAudioSession();
  session.trackDraft('blob:saved'); session.keepSavedUri('blob:saved');
  session.trackDraft('blob:saved'); session.trackDraft('blob:draft');
  session.close(); await flush();
  assert.deepEqual(removed, ['blob:draft']);
});
