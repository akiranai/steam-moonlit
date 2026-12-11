(() => {
  // Lists elements that paint a background, border or shadow, grouped by class, biggest first.
  const seen = new Map();
  for (const el of document.querySelectorAll('body, body *')) {
    const r = el.getBoundingClientRect();
    if (r.width * r.height < 1500) continue;
    const cs = getComputedStyle(el);
    const bg = cs.backgroundColor, bi = cs.backgroundImage;
    const paints = (bg && bg !== 'rgba(0, 0, 0, 0)') || (bi && bi !== 'none' && !bi.startsWith('url('));
    if (!paints) continue;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).join('.') : '';
    const key = el.tagName.toLowerCase() + '.' + cls;
    const prev = seen.get(key);
    if (prev) { prev.n++; continue; }
    seen.set(key, { n: 1, area: Math.round(r.width * r.height), box: Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.left) + ',' + Math.round(r.top), bg, bi: bi === 'none' ? '' : bi.slice(0, 110) });
  }
  return [...seen.entries()].sort((a, b) => b[1].area - a[1].area).map(([k, v]) => `${v.box} x${v.n} ${k}\n     ${v.bg} ${v.bi}`).join('\n');
})()
