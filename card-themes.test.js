'use strict';

const assert = require('node:assert/strict');
const { themes, DEFAULT_THEME_ID, resolveSetThemeId, readThemeId, saveTheme, applyTheme } = require('./card-themes.js');

function luminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map(channel => parseInt(channel, 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first, second) {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function hueAndSaturation(hex) {
  const [red, green, blue] = hex.slice(1).match(/.{2}/g).map(channel => parseInt(channel, 16) / 255);
  const max = Math.max(red, green, blue), min = Math.min(red, green, blue), delta = max - min;
  const lightness = (max + min) / 2;
  let hue = 0;
  if (delta) {
    if (max === red) hue = ((green - blue) / delta) % 6;
    else if (max === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }
  const saturation = delta ? delta / (1 - Math.abs(2 * lightness - 1)) : 0;
  return { hue, saturation };
}

const graphite = themes.find(theme => theme.id === 'graphite');
const original = themes.find(theme => theme.id === 'wortwerk-original');
const violet = themes.find(theme => theme.id === 'ultra-violet-soft-apricot');
const mint = themes.find(theme => theme.id === 'sky-mint-graphite');
const ion = themes.find(theme => theme.id === 'ion-blue-drift-silver');
assert.equal(DEFAULT_THEME_ID, ion.id, 'Ion Blue · Drift Silver is the default');
assert.equal(new Set(themes.map(theme => theme.id)).size, themes.length, 'each design has a unique selection value');
assert.deepEqual(themes.filter(theme => theme !== graphite).map(theme => [theme.front.surface, theme.back.surface]), [
  ['#DDE3EA', '#EAF2F8'],
  ['#6A00F4', '#FFD6A5'],
  ['#B8F7E4', '#25272C'],
  ['#4FC3F7', '#DDE3EA'],
  ['#E445FF', '#141418'],
  ['#111827', '#E7E5E0'],
  ['#5FA6A6', '#E6EBEA'],
  ['#D8A7A9', '#E6D7C8'],
  ['#B5A8B8', '#E3E0DB'],
  ['#7A3E2D', '#E6D3B1'],
  ['#FFDEFD', '#B5D3FF'],
  ['#B8E7FF', '#111111'],
  ['#E2F3F4', '#6DC7D1'],
  ['#F3E7D3', '#A7B8C7'],
  ['#B8AEB8', '#005E99'],
  ['#FACFCE', '#02306E'],
  ['#BBC3CE', '#151619'],
  ['#C6B4FF', '#A3EFEE'],
  ['#19191F', '#492750'],
  ['#FFF0A8', '#9FBCFF']
]);

for (const theme of themes) {
  for (const side of ['front', 'back']) {
    const face = theme[side];
    if (theme !== graphite) {
      assert.ok(['#0B0D10', '#FFFFFF'].includes(face.text), `${theme.name} ${side} uses black or white text`);
      assert.equal(face.muted, face.text, `${theme.name} ${side} supporting text keeps the same high-contrast color`);
    }
    assert.ok(contrast(face.surface, face.text) >= 4.5, `${theme.name} ${side} text has readable contrast`);
    assert.ok(contrast(face.surface, face.muted) >= 4.5, `${theme.name} ${side} supporting text has readable contrast`);
    assert.ok(contrast(face.surface, face['gender-masculine']) >= 4.5, `${theme.name} ${side} masculine marker has readable contrast`);
    assert.ok(contrast(face.surface, face['gender-feminine']) >= 4.5, `${theme.name} ${side} feminine marker has readable contrast`);
    const blue = hueAndSaturation(face['gender-masculine']);
    const red = hueAndSaturation(face['gender-feminine']);
    assert.ok(blue.hue >= 195 && blue.hue <= 240 && blue.saturation >= 0.7, `${theme.name} ${side} masculine marker remains vivid blue`);
    assert.ok((red.hue >= 340 || red.hue <= 15) && red.saturation >= 0.7, `${theme.name} ${side} feminine marker remains vivid red`);
  }
}

const values = new Map();
const storage = {
  getItem(key) { return values.get(key) ?? null; },
  setItem(key, value) { values.set(key, value); }
};
assert.equal(readThemeId(storage), ion.id, 'missing preference uses the new default');
assert.equal(readThemeId({ getItem: () => graphite.id }), graphite.id, 'an explicit choice of the previous default is preserved');
const saved = saveTheme(original.id, storage);
assert.equal(saved.persisted, true);
assert.equal(readThemeId(storage), original.id, 'the saved original design survives reloading after the default changes');
assert.equal(readThemeId({ getItem: () => 'unknown-theme' }), DEFAULT_THEME_ID, 'invalid saved value safely falls back');
for (const { id } of themes) {
  assert.equal(saveTheme(id, storage).persisted, true);
  assert.equal(readThemeId(storage), id);
  assert.equal(resolveSetThemeId({}, id), id);
  assert.equal(resolveSetThemeId({ cardThemeId: id }, DEFAULT_THEME_ID), id);
}

const applied = new Map();
const root = { dataset: {}, style: { setProperty(key, value) { applied.set(key, value); } } };
assert.equal(applyTheme(violet.id, root), violet.id);
assert.equal(root.dataset.cardTheme, violet.id);
assert.equal(applied.get('--study-front-surface'), '#6A00F4');
assert.equal(applied.get('--study-back-gender-feminine'), '#B00020');

const inheritedSet = Object.freeze({ id: 'legacy-set', subjectId: 'french' });
const violetSet = Object.freeze({ id: 'violet-set', cardThemeId: violet.id, folderId: 'red-folder' });
const mintSet = Object.freeze({ id: 'mint-set', cardThemeId: mint.id, folderId: 'red-folder' });
assert.equal(resolveSetThemeId(inheritedSet, ion.id), ion.id, 'legacy sets inherit the current global selection');
assert.equal(resolveSetThemeId(null, ion.id), ion.id, 'missing sets safely inherit the global selection');
assert.equal(resolveSetThemeId({ cardThemeId: '' }, ion.id), ion.id, 'empty overrides use the global design');
assert.equal(resolveSetThemeId({ cardThemeId: 'unknown-theme' }, ion.id), ion.id, 'invalid overrides do not override a valid global design');
assert.equal(resolveSetThemeId(inheritedSet, 'unknown-theme'), DEFAULT_THEME_ID, 'invalid global values use the default design');
assert.equal(resolveSetThemeId(inheritedSet), ion.id, 'missing preferences use Ion Blue · Drift Silver');
assert.equal(resolveSetThemeId(violetSet, 'unknown-theme'), violet.id, 'a valid set override takes priority over an invalid global selection');
assert.equal(resolveSetThemeId(violetSet, ion.id), violet.id);
assert.equal(resolveSetThemeId(mintSet, ion.id), mint.id, 'sets in the same folder retain independent designs');
assert.deepEqual(violetSet, { id: 'violet-set', cardThemeId: violet.id, folderId: 'red-folder' }, 'resolving a design never changes the set or its location');

const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
let preferenceAccesses = 0;
try {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { preferenceAccesses++; return storage; } });
  saveTheme(ion.id, storage);
  applyTheme(resolveSetThemeId(violetSet, ion.id), root);
  assert.equal(root.dataset.cardTheme, violet.id, 'applying a set override changes the displayed card');
  assert.equal(readThemeId(storage), ion.id, 'the global preference is retained after displaying a set override');
  assert.equal(preferenceAccesses, 0, 'resolving and applying a set design never reads or writes global storage');
  applyTheme(resolveSetThemeId(inheritedSet, ion.id), root);
  assert.equal(root.dataset.cardTheme, ion.id, 'another set returns to the global design');
} finally {
  if (storageDescriptor) Object.defineProperty(globalThis, 'localStorage', storageDescriptor);
  else delete globalThis.localStorage;
}

console.log('Card theme tests passed');
