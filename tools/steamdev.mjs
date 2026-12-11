#!/usr/bin/env node
// Small helper to look inside a running Steam (started with `steam -dev`,
// which makes Millennium open a local inspection port on 127.0.0.1:8080).
// Needs Node 22+ (built-in WebSocket and fetch). No dependencies.
//
//   node tools/steamdev.mjs list                      list Steam's pages (title, address)
//   node tools/steamdev.mjs shot <match> <out.png>    picture of the page whose title/address matches
//   node tools/steamdev.mjs eval <match> '<js>'       run a read-only expression in that page
//   node tools/steamdev.mjs classes <match> [depth]   outline of the page's elements and class names
//   node tools/steamdev.mjs restyle <match> <css>     swap in a style sheet from disk without restarting Steam
//                                                     (never reload a Steam window: it goes blank until Steam restarts)
//
// <match> is an exact page title ("Steam" is the main window), or failing that a
// case-insensitive regular expression tested against "title address".
// Never use this to read cookies, tokens or account data.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const THEME_URL = 'https://millennium.host/v1/themes/moonlit/';
/** A style sheet with its @import lines replaced by the files they name. */
function bundle(file) {
  return readFileSync(file, 'utf8').replace(/@import url\(["']?([^"')]+)["']?\);/g, (_, rel) => bundle(resolve(dirname(file), rel)));
}

const PORT = process.env.STEAM_DEBUG_PORT || '8080';
const BASE = `http://127.0.0.1:${PORT}`;

async function targets() {
  let res;
  try { res = await fetch(`${BASE}/json`); }
  catch { throw new Error(`Nothing is listening on ${BASE}. Start Steam with: steam -dev`); }
  return (await res.json()).filter((t) => t.webSocketDebuggerUrl);
}

async function pick(match) {
  const re = new RegExp(match, 'i');
  const all = await targets();
  // An exact title wins ("Steam" is the main window, not "Steam Root Menu").
  const hit = all.find((t) => t.title === match) || all.find((t) => re.test(`${t.title} ${t.url}`));
  if (!hit) throw new Error(`No page matches /${match}/. Pages: ${all.map((t) => t.title).join(' | ')}`);
  return hit;
}

function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const waiting = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      const { resolve, reject } = waiting.get(msg.id);
      waiting.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    }
  });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', () => reject(new Error('Could not connect to the page.')));
  });
  const send = async (method, params = {}) => {
    await ready;
    return new Promise((resolve, reject) => {
      // A page on a workspace that is not showing never answers a capture: give up instead of hanging.
      setTimeout(() => reject(new Error(`No answer to ${method} after 15s (is the Steam window on a visible workspace?)`)), 15000).unref();
      waiting.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  };
  return { send, close: () => ws.close() };
}

async function evaluate(match, expression) {
  const c = connect(await pick(match));
  try {
    const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  } finally { c.close(); }
}

const OUTLINE = (depth) => `(() => {
  const out = [];
  const walk = (el, d) => {
    if (d > ${depth}) return;
    const r = el.getBoundingClientRect();
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\\s+/).filter(Boolean).join('.') : '';
    // Wrappers with no box of their own are skipped in the print-out but still walked.
    const seen = r.width >= 2 && r.height >= 2;
    if (seen) out.push('  '.repeat(d) + el.tagName.toLowerCase() + (cls ? '.' + cls : '') +
      ' [' + Math.round(r.width) + 'x' + Math.round(r.height) + ' @' + Math.round(r.left) + ',' + Math.round(r.top) + ']');
    else if (!el.children.length) return;
    for (const ch of el.children) walk(ch, d + 1);
  };
  walk(document.body, 0);
  return out.join('\\n');
})()`;

const [cmd, a, b] = process.argv.slice(2);
try {
  if (cmd === 'list') {
    for (const t of await targets()) console.log(`${t.type.padEnd(8)} ${t.title}  <${t.url.slice(0, 90)}>`);
  } else if (cmd === 'shot' && a && b) {
    const c = connect(await pick(a));
    const r = await c.send('Page.captureScreenshot', { format: 'png' });
    c.close();
    writeFileSync(b, Buffer.from(r.data, 'base64'));
    console.log(`saved ${b}`);
  } else if (cmd === 'eval' && a && b) {
    const v = await evaluate(a, b);
    console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  } else if (cmd === 'classes' && a) {
    console.log(await evaluate(a, OUTLINE(Number(b) || 6)));
  } else if (cmd === 'click' && a && b) {
    // A real pointer click on the first element matching a CSS selector (for opening menus and
    // chats to look at them; never for buying, posting or sending). Optional third value: 2 = double click.
    const right = process.argv[5] === 'right';
    const count = right ? 1 : Number(process.argv[5]) || 1;
    const pos = await evaluate(a, `(() => { const e = document.querySelector(${JSON.stringify(b)}); if (!e) return null; let r = e.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) { e.scrollIntoView({block:'center', inline:'nearest'}); r = e.getBoundingClientRect(); } return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!pos) throw new Error(`Nothing matches ${b}`);
    const c = connect(await pick(a));
    await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pos.x, y: pos.y });
    for (let i = 1; i <= count; i++) {
      await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: right ? 'right' : 'left', clickCount: i });
      await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: right ? 'right' : 'left', clickCount: i });
    }
    c.close();
    console.log(`clicked at ${Math.round(pos.x)},${Math.round(pos.y)}`);
  } else if (cmd === 'restyle' && a && b) {
    // Steam's windows cannot be reloaded (a reload leaves them blank until Steam restarts).
    // Instead the style sheet is read from disk, its @imports joined, and swapped in place.
    const css = bundle(resolve(b)).replace(/url\((["']?)\.\.\//g, `url($1${THEME_URL}`);
    const expr = `(() => {
      for (const l of document.querySelectorAll('link[href*="millennium.host/v1/themes/"]')) l.disabled = true;
      let s = document.getElementById('moonlit-dev');
      if (!s) { s = document.createElement('style'); s.id = 'moonlit-dev'; document.head.append(s); }
      s.textContent = ${JSON.stringify(css)};
      return s.textContent.length;
    })()`;
    console.log(`restyled (${await evaluate(a, expr)} characters)`);
  } else {
    console.log('usage: steamdev.mjs list | shot <match> <out.png> | eval <match> <js> | classes <match> [depth] | restyle <match> <css file> | click <match> <selector> [2|right]');
    process.exit(cmd ? 2 : 0);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
