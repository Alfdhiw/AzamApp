// Tests do not query a real phone, grant permissions, or send settings to a server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function loadTs(relative, mocks = {}) {
  const file = path.join(root, relative);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(name => {
    if (name in mocks) return mocks[name];
    throw new Error(`Unexpected dependency: ${name}`);
  }, module, module.exports);
  return module.exports;
}
const helpers = loadTs('src/blocker-apps.ts');
const installed = (label = 'WhatsApp', packageName = 'com.whatsapp') => ({ label, packageName });
const empty = () => ({ custom_apps: [], blocked_apps: [], blocked_packages: [] });

test('normalization keeps installed labels/packages, excludes Azam, deduplicates and sorts', () => {
  const apps = helpers.normalizeInstalledBlockerApps([
    { label: ' Zeta ', packageName: ' com.zeta ', icon: 'base64' }, installed('Alpha', 'com.alpha'),
    installed('Duplicate', 'com.zeta'), installed('Azam', 'com.azam'), installed('', 'com.empty'),
    installed('No package', ''), null, { label: 42, packageName: 'com.bad' },
  ], 'com.azam');
  assert.deepEqual(apps.map(app => app.label), ['Alpha', 'Zeta']);
  assert.equal(apps[1].packageName, 'com.zeta');
  assert.equal(apps[1].icon, 'base64');
  assert.throws(() => helpers.normalizeInstalledBlockerApps({}, 'com.azam'));
});

test('installed selection saves the actual package with no manual name/category fields', () => {
  const settings = empty();
  const patch = helpers.selectInstalledBlockerApp(settings, installed());
  assert.deepEqual(patch, { custom_apps: [{ name: 'WhatsApp', category: 'Lainnya', package: 'com.whatsapp' }],
    blocked_apps: ['WhatsApp'], blocked_packages: ['com.whatsapp'] });
  assert.deepEqual(settings, empty()); // no mutation of caller settings
  assert.throws(() => helpers.selectInstalledBlockerApp(settings, installed('Fake', '')), /tidak valid/);
});

test('built-in apps select their existing tile instead of creating duplicate custom apps', () => {
  for (const [name, packages] of Object.entries(helpers.BLOCKED_PACKAGE_MAP)) {
    for (const pkg of packages) {
      const patch = helpers.selectInstalledBlockerApp(empty(), installed(`${name} localized`, pkg));
      assert.deepEqual(patch.custom_apps, []);
      assert.deepEqual(patch.blocked_apps, [name]);
      assert.deepEqual(patch.blocked_packages, [pkg]);
    }
  }
});

test('a different package with a reserved display label never selects the wrong built-in app', () => {
  for (const name of ['Instagram', 'Game']) {
    const patch = helpers.selectInstalledBlockerApp(empty(), installed(name, 'com.other'));
    assert.deepEqual(patch.blocked_apps, [`${name} (aplikasi lain)`]);
    assert.deepEqual(patch.blocked_packages, ['com.other']);
    assert.equal(helpers.BLOCKED_PACKAGE_MAP[patch.blocked_apps[0]], undefined);
  }
});

test('repeated selection is idempotent and existing custom package/category names are retained', () => {
  const first = helpers.selectInstalledBlockerApp(empty(), installed(), 'Game');
  assert.deepEqual(helpers.selectInstalledBlockerApp(first, installed('Localized WhatsApp'), 'Lainnya'), first);
  assert.equal(helpers.isInstalledBlockerAppSelected(first, installed()), true);
  assert.equal(helpers.isInstalledBlockerAppSelected(empty(), installed()), false);
});

test('legacy manual app without a package can be repaired by picking the installed app', () => {
  const settings = { ...empty(), custom_apps: [{ name: 'whatsapp', category: 'Sosmed', package: '' }], blocked_apps: ['whatsapp'] };
  const patch = helpers.selectInstalledBlockerApp(settings, installed());
  assert.equal(patch.custom_apps.length, 1);
  assert.deepEqual(patch.custom_apps[0], { name: 'whatsapp', category: 'Sosmed', package: 'com.whatsapp' });
  assert.deepEqual(patch.blocked_apps, ['whatsapp']);
});

test('same display name with a different package does not overwrite another app', () => {
  const first = helpers.selectInstalledBlockerApp(empty(), installed());
  assert.throws(() => helpers.selectInstalledBlockerApp(first, installed('WhatsApp', 'com.other')), /nama ini/);
  assert.equal(first.custom_apps[0].package, 'com.whatsapp');
});

test('selection validates backend limits, including known variants used by native config', () => {
  const full = { ...empty(), blocked_apps: Array.from({ length: 30 }, (_, i) => `App ${i}`) };
  assert.throws(() => helpers.selectInstalledBlockerApp(full, installed()), /Maksimal 30/);
  const packages = { ...empty(), blocked_packages: Array.from({ length: 29 }, (_, i) => `com.app${i}`) };
  assert.throws(() => helpers.selectInstalledBlockerApp(packages, installed('TikTok', 'com.zhiliaoapp.musically')), /Maksimal 30/);
  const custom = { ...empty(), custom_apps: Array.from({ length: 60 }, (_, i) => ({ name: `App ${i}`, category: 'Lainnya', package: `com.app${i}` })) };
  assert.throws(() => helpers.selectInstalledBlockerApp(custom, installed()), /sudah penuh/);
});

test('deselecting a custom tile removes its native package and reselecting restores it', () => {
  const first = helpers.selectInstalledBlockerApp(empty(), installed());
  const off = { ...first, ...helpers.toggleBlockerAppSelection(first, 'WhatsApp') };
  assert.deepEqual(off.blocked_apps, []);
  assert.deepEqual(off.blocked_packages, []);
  assert.equal(helpers.isInstalledBlockerAppSelected(off, installed()), false);
  const on = helpers.toggleBlockerAppSelection(off, 'WhatsApp');
  assert.deepEqual(on.blocked_packages, ['com.whatsapp']);
  assert.equal(off.custom_apps.length, 1); // library metadata remains
});

test('four tiles and three gutters fit compact, medium and large phone grids', () => {
  for (const width of [220, 244, 280, 320, 360, 480]) {
    const tile = helpers.blockerAppTileWidth(width);
    assert.ok(tile >= 44);
    assert.equal(tile * 4 + 10 * 3, width);
  }
  assert.equal(helpers.blockerAppTileWidth(0), undefined);
});

test('picker and installed-status checks share the same real loader and package visibility', async () => {
  let calls = 0;
  const bridge = loadTs('src/blocker.ts', {
    'expo-constants': { expoConfig: { android: { package: 'com.azam' } } },
    'react-native': { Platform: { OS: 'android' } },
    '../modules/azam-blocker/src': {}, './blocker-apps': helpers,
    'react-native-launcher-kit': { InstalledApps: { getSortedApps: async options => {
      calls++; assert.deepEqual(options, { includeVersion: false, includeAccentColor: false });
      return [installed(), installed('Azam', 'com.azam')];
    } } },
  });
  assert.equal((await bridge.loadInstalledApps()).length, 1);
  assert.deepEqual([...await bridge.loadInstalledPackages()], ['com.whatsapp']);
  assert.equal(calls, 2);
});

test('missing native module and malformed native responses do not crash the page', async () => {
  for (const platform of ['web', 'android']) {
    const bridge = loadTs('src/blocker.ts', {
      'expo-constants': {}, 'react-native': { Platform: { OS: platform } },
      '../modules/azam-blocker/src': {}, './blocker-apps': helpers,
    });
    assert.equal(await bridge.loadInstalledApps(), null);
    assert.equal(await bridge.loadInstalledPackages(), null);
  }
});

function find(tree, id) {
  if (!tree || typeof tree !== 'object') return;
  if (tree.props?.testID === id) return tree;
  for (const child of [tree.props?.children].flat(Infinity)) {
    const result = find(child, id); if (result) return result;
  }
}
function pickerHarness({ platform = 'android', apps = [installed()], settings = empty(), update = async () => true } = {}) {
  const slots = [], effects = [], requests = [], patches = [], modals = [], notices = [];
  let cursor = 0; let removed = false;
  const element = (type, props) => ({ type, props });
  const react = {
    useState: initial => {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }];
    },
    useRef: initial => {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useCallback: fn => fn,
    useEffect: fn => { if (!effects.length) effects.push(fn); },
  };
  const { InstalledAppPicker } = loadTs('src/components/InstalledAppPicker.tsx', {
    react,
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': { Image: 'Image', View: 'View', Platform: { OS: platform }, AppState: {
      addEventListener: () => ({ remove: () => { removed = true; } }),
    } },
    '@/src/AppContext': { useApp: () => ({ settings, modal: {}, updateSettings: async patch => { patches.push(patch); return update(patch); },
      setModal: value => modals.push(value), notify: message => notices.push(message) }) },
    '@/src/blocker': { loadInstalledApps: async () => { requests.push(true); return typeof apps === 'function' ? apps() : apps; } },
    '@/src/blocker-apps': helpers,
    '@/src/theme': { useTheme: () => ({ colors: {} }), makeStyles: fn => () => fn({}) },
    './ui': { Icon: 'Icon', T: 'T', Tap: 'Tap', Button: 'Button', Status: 'Status' },
  });
  const render = () => { cursor = 0; return InstalledAppPicker(); };
  render(); const cleanup = effects[0]();
  return { render, cleanup, requests, patches, modals, notices, isRemoved: () => removed };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 10));

test('opening the sheet loads installed apps automatically; tap saves and closes without a form', async () => {
  const h = pickerHarness();
  await settle();
  assert.equal(h.requests.length, 1);
  const row = find(h.render(), 'installed-app-com.whatsapp');
  assert.ok(row);
  await row.props.onPress(); await settle();
  assert.equal(h.patches.length, 1);
  assert.deepEqual(h.patches[0].blocked_packages, ['com.whatsapp']);
  assert.deepEqual(h.modals, [null]);
  assert.equal(h.notices.length, 1);
  h.cleanup(); assert.equal(h.isRemoved(), true);
});

test('already-selected installed apps are marked and cannot be submitted again', async () => {
  const settings = helpers.selectInstalledBlockerApp(empty(), installed());
  const h = pickerHarness({ settings }); await settle();
  const row = find(h.render(), 'installed-app-com.whatsapp');
  assert.equal(row.props.disabled, true);
  await row.props.onPress();
  assert.equal(h.patches.length, 0); h.cleanup();
});

test('failed saves keep the picker open for retry; repeated taps during save are ignored', async () => {
  let resolve;
  const h = pickerHarness({ update: () => new Promise(done => { resolve = done; }) }); await settle();
  const row = find(h.render(), 'installed-app-com.whatsapp');
  row.props.onPress(); row.props.onPress();
  assert.equal(h.patches.length, 1);
  resolve(false); await settle();
  assert.equal(h.modals.length, 0);
  assert.ok(find(h.render(), 'add-app-error'));
  assert.equal(find(h.render(), 'installed-app-com.whatsapp').props.disabled, false); h.cleanup();
});

test('all apps remain reachable beyond the old 80-app cutoff', async () => {
  const apps = Array.from({ length: 105 }, (_, i) => installed(`App ${i}`, `com.app${i}`));
  const h = pickerHarness({ apps }); await settle();
  assert.equal(find(h.render(), 'installed-app-com.app104'), undefined);
  find(h.render(), 'installed-apps-show-more').props.onPress();
  find(h.render(), 'installed-apps-show-more').props.onPress();
  assert.ok(find(h.render(), 'installed-app-com.app104'));
  assert.equal(find(h.render(), 'installed-apps-show-more'), undefined); h.cleanup();
});

test('unavailable Android module or empty list offers retry instead of manual package input', async () => {
  for (const apps of [null, []]) {
    const h = pickerHarness({ apps }); await settle();
    assert.ok(find(h.render(), 'add-app-retry-button'));
    assert.equal(find(h.render(), 'add-app-name-input'), undefined);
    assert.equal(find(h.render(), 'add-app-save-button'), undefined);
    find(h.render(), 'add-app-retry-button').props.onPress(); await settle();
    assert.equal(h.requests.length, 2); h.cleanup();
  }
});

test('web and iOS never read Android apps or expose a manual add form', async () => {
  for (const platform of ['web', 'ios']) {
    const h = pickerHarness({ platform }); await settle();
    assert.ok(find(h.render(), 'installed-apps-unavailable'));
    assert.equal(h.requests.length, 0);
    assert.equal(find(h.render(), 'add-app-name-input'), undefined); h.cleanup();
  }
});

test('Focus places Add immediately after Game in the same grid, preserving existing custom tiles', () => {
  const source = readFileSync(path.join(root, 'src/screens/Focus.tsx'), 'utf8');
  assert.doesNotMatch(source, /Aplikasi di ponselmu|Tambahkan aplikasi apa pun/);
  const grid = source.slice(source.indexOf('<View testID="blocked-app-grid"'), source.indexOf('<Button testID="blocker-demo-button"'));
  assert.ok(grid.indexOf('APPS.map') < grid.indexOf('testID="add-app-button"'));
  assert.ok(grid.indexOf('testID="add-app-button"') < grid.indexOf('customApps.map'));
  assert.match(grid, /Pilih aplikasi terpasang/);
  assert.match(source, /blockerAppTileWidth\(appGridWidth\)/);
  const sheets = readFileSync(path.join(root, 'src/components/FormSheets.tsx'), 'utf8');
  assert.match(sheets, /InstalledAppPicker as AddAppSheet/);
  assert.doesNotMatch(sheets, /add-app-name-input|add-app-category-|add-app-save-button|add-app-installed-button/);
});
