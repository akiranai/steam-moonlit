#!/usr/bin/env node
// Joins the sky drawing script (tools/sky/, adapted from the author's own sky code) into
// one plain script Steam can load: theme/js/sky.js.
//   node tools/build-sky.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const model = readFileSync(join(root, 'tools/sky/sky-model.js'), 'utf8').replace(/^export /gm, '');
const sky = readFileSync(join(root, 'tools/sky/sky.js'), 'utf8')
  .replace(/^import \{[\s\S]*?\} from '\.\/sky-model\.js';\n/m, '')
  .replace(/^export /gm, '');
if (/^\s*(import|export) /m.test(model + sky)) throw new Error('An import or export is left over; check tools/sky/.');

const boot = `
// ---- Steam: put the sky behind the main window ----
function moonlitSky() {
  if (window.__moonlitSky || !document.body) return;
  // skin.json loads this script only into the main Steam window.
  const canvas = document.createElement('canvas');
  canvas.id = 'moonlit-sky';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  // The sky moves (aurora, twinkle, the odd shooting star) only while the Steam window is in
  // front and showing. The theme option "Still sky" sets --moonlit-sky-still, which freezes it.
  const still = () => getComputedStyle(document.documentElement).getPropertyValue('--moonlit-sky-still').trim() !== '';
  let changed = () => {};
  let was = still();
  // The option can change while Steam runs: looked at when the window gains or loses focus.
  const recheck = () => { const now = still(); if (now !== was) { was = now; changed(); } };
  window.addEventListener('focus', recheck);
  window.addEventListener('blur', recheck);
  // The moon sits at the top right of the page area, under the top bar.
  const area = { getBoundingClientRect: () => (document.querySelector('.ContentFrame') || document.body).getBoundingClientRect() };
  window.__moonlitSky = startSky(canvas, { area, reduced: still, onReduce: (fn) => { changed = fn; } });
}
// The sky reads its colours from the theme's style sheet, which may arrive after this script:
// wait for it (checked every 200 ms, given up after 30 s; nothing runs after that).
function moonlitWhenReady(tries) {
  const ready = document.body && getComputedStyle(document.documentElement).getPropertyValue('--bg-glow').trim();
  if (ready) moonlitSky();
  else if (tries > 0) setTimeout(() => moonlitWhenReady(tries - 1), 200);
}
moonlitWhenReady(150);
`;

const out = `// Built by tools/build-sky.mjs from tools/sky/. Do not edit here.\n(() => {\n'use strict';\n${model}\n${sky}\n${boot}})();\n`;
writeFileSync(join(root, 'theme/js/sky.js'), out);
console.log(`theme/js/sky.js written (${out.length} bytes)`);
