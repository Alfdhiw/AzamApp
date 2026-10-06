// Offline UI/asset regression checks. Never opens Settings or grants a real permission.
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
  const requireMock = name => {
    if (name in mocks) return mocks[name];
    if (name.endsWith('.png')) {
      const file = path.resolve(path.dirname(path.join(root, relative)), name);
      readFileSync(file); // Fail if an asset is missing; never fall back to an online host.
      return file;
    }
    throw new Error(`Unexpected dependency: ${name}`);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(requireMock, module, module.exports);
  return module.exports;
}
const guide = loadTs('src/accessibility-guide.ts');
const translations = loadTs('src/accessibilityGuideText.ts', { './accessibility-guide': guide });

test('guide follows exactly five ordered Android settings steps', () => {
  assert.deepEqual(guide.ACCESSIBILITY_GUIDE_IDS,
    ['settings', 'accessibility', 'downloaded-apps', 'azam-service', 'enable-toggle']);
  assert.deepEqual(translations.accessibilityGuideText('id').steps.map(step => step.title),
    ['Pengaturan', 'Aksesibilitas', 'Aplikasi yang didownload', 'Pemblokir aplikasi Azam', 'Gunakan Pemblokir aplikasi Azam']);
});
test('service label matches the real Android resource and Settings shortcut stays accurate', () => {
  const xml = readFileSync(path.join(root, 'modules/azam-blocker/android/src/main/res/values/strings.xml'), 'utf8');
  const label = xml.match(/name="azam_accessibility_service_name">([^<]+)</)[1];
  assert.equal(guide.AZAM_ACCESSIBILITY_LABEL, label);
  const kotlin = readFileSync(path.join(root, 'modules/azam-blocker/android/src/main/java/com/azam/blocker/AzamBlockerModule.kt'), 'utf8');
  assert.match(kotlin, /Settings\.ACTION_ACCESSIBILITY_SETTINGS/);
  assert.match(translations.accessibilityGuideText('id').shortcut, /langkah 2/);
});
test('out-of-range or invalid navigation cannot select a nonexistent image', () => {
  for (const [input, expected] of [[-1, 0], [0, 0], [2.8, 2], [4, 4], [5, 4], [100, 4], [NaN, 0], [Infinity, 0]]) {
    assert.equal(guide.accessibilityGuideStep(input), expected);
  }
});
test('all five PNGs are local, valid, portrait and budgeted; no external image URL is required', () => {
  const filenames = ['01-settings.png', '02-accessibility.png', '03-downloaded-apps.png', '04-azam-service.png', '05-enable-toggle.png'];
  let totalBytes = 0;
  for (const filename of filenames) {
    const data = readFileSync(path.join(root, 'assets/images/accessibility-guide', filename));
    assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(data.subarray(12, 16).toString(), 'IHDR');
    const width = data.readUInt32BE(16), height = data.readUInt32BE(20);
    assert.ok(width >= 512 && height > width);
    totalBytes += data.length;
  }
  assert.ok(totalBytes < 6 * 1024 * 1024);
});
test('all languages include five instructions, AI disclosure and manual-permission explanation', () => {
  for (const lang of ['id', 'en', 'ms', 'ar']) {
    const tx = translations.accessibilityGuideText(lang);
    assert.deepEqual(Object.keys(tx), Object.keys(translations.accessibilityGuideText('id')));
    assert.equal(tx.steps.length, 5);
    assert.ok(tx.steps.every(step => step.title && step.instruction));
    assert.ok(tx.illustration && tx.disclaimer && tx.shortcut && tx.returnHint);
    assert.ok(tx.steps[3].instruction.includes(guide.AZAM_ACCESSIBILITY_TOGGLE));
  }
});

function harness(lang = 'id', rtl = false) {
  const slots = [];
  let cursor = 0;
  const element = (type, props) => ({ type, props });
  const { AccessibilityPermissionGuide } = loadTs('src/components/AccessibilityPermissionGuide.tsx', {
    react: { useState: initial => {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }];
    } },
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': { Image: 'Image', View: 'View', I18nManager: { isRTL: rtl }, StyleSheet: { create: value => value } },
    '@/src/i18n': { useI18n: () => ({ lang }) },
    '@/src/theme': { useTheme: () => ({ colors: {} }) },
    '@/src/accessibility-guide': guide,
    '@/src/accessibilityGuideText': translations,
    './ui': { Icon: 'Icon', T: 'T', Tap: 'Tap' },
  });
  return () => { cursor = 0; return AccessibilityPermissionGuide(); };
}
function find(tree, id) {
  if (!tree || typeof tree !== 'object') return;
  if (tree.props?.testID === id) return tree;
  for (const child of [tree.props?.children].flat(Infinity)) {
    const result = find(child, id); if (result) return result;
  }
}
test('first image and accessible step indicators are rendered on opening the guide', () => {
  const tree = harness()();
  assert.ok(find(tree, 'accessibility-guide-image-1'));
  assert.equal(find(tree, 'accessibility-guide-step-1').props.accessibilityState.selected, true);
  assert.equal(find(tree, 'accessibility-guide-previous').props.disabled, true);
  assert.equal(find(tree, 'accessibility-guide-next').props.disabled, false);
  assert.ok(find(tree, 'accessibility-guide-image-1').props.accessibilityLabel.includes('Pengaturan'));
});
test('Next/Previous and numbered selectors navigate all five images without touching native state', () => {
  const render = harness();
  for (let index = 0; index < 4; index++) find(render(), 'accessibility-guide-next').props.onPress();
  assert.ok(find(render(), 'accessibility-guide-image-5'));
  assert.equal(find(render(), 'accessibility-guide-next').props.disabled, true);
  find(render(), 'accessibility-guide-next').props.onPress(); // Bounds hold even when invoked outside Pressable.
  assert.ok(find(render(), 'accessibility-guide-image-5'));
  find(render(), 'accessibility-guide-previous').props.onPress();
  assert.ok(find(render(), 'accessibility-guide-image-4'));
  find(render(), 'accessibility-guide-step-2').props.onPress();
  assert.ok(find(render(), 'accessibility-guide-image-2'));
});
test('an image failure retains textual guidance and does not break other steps', () => {
  const render = harness();
  find(render(), 'accessibility-guide-image-1').props.onError();
  assert.ok(find(render(), 'accessibility-guide-image-error'));
  assert.ok(find(render(), 'accessibility-guide-instruction').props.children);
  find(render(), 'accessibility-guide-next').props.onPress();
  assert.ok(find(render(), 'accessibility-guide-image-2'));
  assert.equal(find(render(), 'accessibility-guide-image-error'), undefined);
});
test('navigation respects RTL and touch targets remain at least 44 dp high', () => {
  const tree = harness('ar', true)();
  const previous = find(tree, 'accessibility-guide-previous');
  assert.equal(previous.props.children[0].props.name, 'chevron-forward');
  for (const id of ['accessibility-guide-previous', 'accessibility-guide-next', 'accessibility-guide-step-1']) {
    assert.ok(find(tree, id).props.style[0].minHeight >= 44);
  }
});
test('the guide is embedded in the existing permission sheet; OS permission entry point is unchanged', () => {
  const source = readFileSync(path.join(root, 'src/components/FormSheets.tsx'), 'utf8');
  const sheet = source.slice(source.indexOf('export function BlockerPermissionSheet()'), source.indexOf('const useStyles = makeStyles'));
  assert.match(sheet, /<AccessibilityPermissionGuide\s*\/>/);
  assert.match(sheet, /await blocker\.openAccessibilitySettings\(\)/);
  assert.match(sheet, /blocker-open-accessibility-button/);
  assert.match(sheet, /blocker-permission-cancel-button/);
  assert.doesNotMatch(sheet, /blocker\.configure|updateSettings\(/);
});
