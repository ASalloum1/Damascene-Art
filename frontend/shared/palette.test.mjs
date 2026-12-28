import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PAPER_COLORS } from './paperColors.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const css = read('./palette.css');
const block = (start, text = css) => Object.fromEntries([...text.slice(text.indexOf(start)).split('}')[0]
  .matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
const light = block(':root {');
const dark = { ...light, ...block(":root[data-color-mode='dark'] {") };

function hex(tokens, name) {
  const value = tokens[name];
  assert.ok(value, `${name} is missing`);
  const alias = value.match(/^var\((--[a-z0-9-]+)\)$/);
  if (alias) return hex(tokens, alias[1]);
  assert.match(value, /^#[0-9A-F]{6}$/i, `${name}: ${value}`);
  return value;
}
const channels = (colour) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));
const tint = (front, back, share) => '#' + channels(front)
  .map((value, at) => Math.round(value * share + channels(back)[at] * (1 - share)).toString(16).padStart(2, '0')).join('');
function luminance(colour) {
  const [r, g, b] = channels(colour).map((value) => value / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}
function assertPairs(tokens, texts, backgrounds, least) {
  const low = [];
  for (const text of texts) for (const background of backgrounds) {
    const ratio = contrast(hex(tokens, text), hex(tokens, background));
    if (ratio < least) low.push(`${text} on ${background}: ${ratio.toFixed(2)}`);
  }
  assert.deepEqual(low, []);
}

test('the contrast formula matches the WCAG reference points', () => {
  assert.equal(contrast('#000000', '#FFFFFF'), 21);
  assert.equal(contrast('#767676', '#FFFFFF').toFixed(2), '4.54');
});

test('light: every text colour is readable on white, on cream and on the bands', () => {
  assertPairs(light, ['--color-navy', '--color-text-primary', '--color-text-secondary', '--color-stone', '--color-stone-mid', '--color-stone-dark',
    '--color-gold-dark', '--color-red', '--color-green', '--color-orange', '--color-blue', '--color-purple'],
  ['--color-white', '--color-cream', '--color-cream-dark'], 4.5);
});

test('dark: every text colour is readable from the page up to a raised card', () => {
  assertPairs(dark, ['--dark-text', '--dark-text-2', '--dark-muted', '--dark-gold', '--dark-gold-text', '--color-gold-dark',
    '--color-red', '--color-green', '--color-orange', '--color-blue', '--color-purple'],
  ['--dark-page', '--dark-field', '--dark-bar', '--dark-surface', '--dark-raised'], 4.5);
});

/** A see-through colour of the palette, such as a badge's tint, painted over a solid one. */
function wash(tokens, name, back) {
  const value = tokens[name];
  const alias = value.match(/^var\((--[a-z0-9-]+)\)$/);
  if (alias) return wash(tokens, alias[1], back);
  const [, colour, share] = value.match(/^color-mix\(in srgb, var\((--[a-z0-9-]+)\) (\d+)%, transparent\)$/);
  return tint(hex(tokens, colour), back, Number(share) / 100);
}

test('a badge stays readable on its own tint, also in a hovered or chosen row', () => {
  const badges = [['--color-gold-dark', '--color-gold-bg'],
    ...['red', 'green', 'orange', 'blue', 'purple'].map((name) => [`--color-${name}`, `--color-${name}-bg`])];
  const low = [];
  for (const [tokens, backgrounds] of [[light, ['--color-white']], [dark, ['--dark-surface', '--dark-raised']]]) {
    const card = hex(tokens, backgrounds[0]);
    const rows = [...backgrounds.map((name) => [name, hex(tokens, name)]), ['a hovered row', wash(tokens, '--color-row-hover', card)]];
    for (const [label, badge] of badges) for (const [where, back] of rows) {
      const ratio = contrast(hex(tokens, label), wash(tokens, badge, back));
      if (ratio < 4.5) low.push(`${tokens === dark ? 'dark' : 'light'} ${label} over ${where}: ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(low, []);
});

test('the main text reaches 7:1 in both modes', () => {
  assertPairs(light, ['--color-text-primary'], ['--color-white', '--color-cream'], 7);
  assertPairs(dark, ['--color-text-primary'], ['--dark-page', '--dark-surface'], 7);
});

test('labels stay readable on solid buttons, at rest and under the pointer', () => {
  for (const tokens of [light, dark]) {
    assertPairs(tokens, ['--color-on-main'], ['--color-main', '--color-main-hover'], 7);
    assertPairs(tokens, ['--color-text-on-gold'], ['--color-gold', '--color-gold-hover'], 4.5);
    assertPairs(tokens, ['--color-on-danger'], ['--color-danger-fill'], 4.5);
    assertPairs(tokens, ['--color-on-status'], ['--color-green', '--color-orange', '--color-blue', '--color-purple'], 4.5);
    assertPairs(tokens, ['--color-text-on-navy', '--color-gold', '--color-gold-light'], ['--color-navy', '--color-navy-deep'], 4.5);
  }
});

/** The value of a name that mixes two solid colours: color-mix(in srgb, var(--a) 74%, var(--b)). An alias or a hex passes through. */
function solid(tokens, name) {
  const value = tokens[name];
  const alias = value.match(/^var\((--[a-z0-9-]+)\)$/);
  if (alias) return solid(tokens, alias[1]);
  const mix = value.match(/^color-mix\(in srgb, var\((--[a-z0-9-]+)\) (\d+)%, var\((--[a-z0-9-]+)\)\)$/);
  return mix ? tint(hex(tokens, mix[1]), hex(tokens, mix[3]), Number(mix[2]) / 100) : hex(tokens, name);
}

// #404: walnut round the light pages, pearl round the dark ones.
test('what stands on the frame is readable, in light and dark', () => {
  const low = [];
  for (const [mode, tokens] of [['light', light], ['dark', dark]]) {
    const frame = solid(tokens, '--color-frame');
    const open = wash(tokens, '--color-frame-open', frame);
    const pairs = [
      ...['ink', 'muted', 'accent'].map((name) => [`--color-frame-${name}`, 'the frame', frame, 4.5]),
      ['--color-frame-ink', 'the open entry', open, 4.5],
      ['--color-frame-accent', 'the open entry', open, 3],
      ['--color-frame-gold', 'the frame', frame, 3],
      ['--color-frame-on-badge', 'its badge', solid(tokens, '--color-frame-badge'), 4.5],
      ['--color-text-on-navy', 'a tooltip', solid(tokens, '--color-plate'), 7],
    ];
    for (const [name, where, back, least] of pairs) {
      const ratio = contrast(solid(tokens, name), back);
      if (ratio < least) low.push(`${mode} ${name} on ${where}: ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(low, []);
});

test('the names of a page\'s parts are readable in their box, on every surface that it lies on', () => {
  const low = [];
  for (const [mode, tokens, surfaces] of [['light', light, ['--color-cream', '--color-white']], ['dark', dark, ['--dark-page', '--dark-surface']]]) {
    const open = solid(tokens, '--color-tabs-open');
    const pairs = [
      ['--color-text-primary', 'the open part', open, 7],
      ['--color-text-secondary', 'the open part', open, 4.5],
      ['--color-text-on-gold', 'the badge of waiting work', solid(tokens, '--color-gold'), 4.5],
      ...surfaces.map((surface) => ['--color-text-secondary', `the box on ${surface}`, wash(tokens, '--color-tabs', hex(tokens, surface)), 4.5]),
    ];
    for (const [name, where, back, least] of pairs) {
      const ratio = contrast(solid(tokens, name), back);
      if (ratio < least) low.push(`${mode} ${name} on ${where}: ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(low, []);
});

test('field edges and the focus ring reach 3:1 on their backgrounds', () => {
  assertPairs(light, ['--color-field-border', '--color-focus'], ['--color-white', '--color-cream'], 3);
  assertPairs(dark, ['--color-field-border', '--color-focus'], ['--dark-page', '--dark-surface'], 3);
});

test('the dark page is not pure black and its text is not pure white', () => {
  assert.notEqual(hex(dark, '--dark-page').toUpperCase(), '#000000');
  assert.notEqual(hex(dark, '--dark-text').toUpperCase(), '#FFFFFF');
});

test('the colours of the printed labels are the light values of the palette', () => {
  for (const [name, value] of Object.entries(PAPER_COLORS)) assert.equal(value, light[name], name);
});

// The emails have colours of their own (App\Support\EmailColors). Neither the panels nor the customer site has the same
// ones, so what is checked is that their words can be read. The pairs are those of backend/resources/views/components/email and emails.
test('the words of the emails reach 4.5:1 on their backgrounds', () => {
  const php = readFileSync(new URL('../../backend/app/Support/EmailColors.php', import.meta.url), 'utf8');
  const emails = Object.fromEntries([...php.matchAll(/const (\w+) = '([^']*)'/g)].map(([, name, value]) => [name, value]));
  assertPairs(emails, ['TEXT', 'TEXT_SOFT', 'NAVY', 'GOLD_DARK', 'GREEN', 'RED'], ['WHITE'], 4.5);
  assertPairs(emails, ['GOLD_DARK'], ['CREAM'], 4.5);
  assertPairs(emails, ['NAVY'], ['CREAM_DARK', 'GOLD'], 4.5);
  assertPairs(emails, ['WHITE', 'GOLD', 'GOLD_LIGHT'], ['NAVY'], 4.5);
});

// The storefront serves the staff sign-in, and its own :root has other values under these names.
test('the staff sign-in carries the values of the staff apps, in light and dark', () => {
  const files = ['./palette.css', './workbenchTokens.css', './type.css'].map(read);
  const staffLight = Object.assign({}, ...files.map((text) => block(':root {', text)));
  const staffDark = { ...staffLight, ...block(":root[data-color-mode='dark'] {", files[0]), ...block(":root[data-color-mode='dark'] {", files[1]) };
  const resolve = (names, value) => value.replace(/^var\((--[\w-]+)\)$/, (_, name) => resolve(names, names[name]));
  const page = read('./staffLogin/staffLoginSurface.css');
  for (const [mode, names, selector] of [['light', staffLight, '.staff-login-surface {'], ['dark', staffDark, ".staff-login-surface[data-mode='dark'] {"]]) {
    for (const [name, value] of Object.entries(block(selector, page))) {
      if (names[name]) assert.equal(value.toLowerCase(), resolve(names, names[name]).toLowerCase(), `${mode}: ${name}`);
      else assert.ok(['--radius-md', '--radius-full'].includes(name), `${name} is not a value of the staff apps`);
    }
  }
});
