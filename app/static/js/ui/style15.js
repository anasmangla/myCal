import { el, esc, panel, close } from './planner.js';
import { styleOf, preset, swatch, rgb, contrast } from './swatch.js';
import { extras, styleKey, overlaps15, suggestions15 } from '../features/style15.js';
import { themes, patterns } from '../features/program.js';
export const extraFields = `<label><span><input type="checkbox" id="ink16"> Pattern color</span><input type="color" id="patternColor16" value="#ffffff"></label><label>Co-host name<input maxlength="32" id="coHost15" placeholder="Optional"></label><label>Second edge<input type="color" id="edgeColor15"></label><label>Symbol spacing<input type="range" min="3" max="64" id="spacing15"></label><label>Black ink<select id="inkPattern15"><option value="">Use original</option>${patterns.map((x) => `<option>${x}</option>`).join('')}</select></label>
<details id="logo15"><summary>Sample logo or header</summary><div class="tools14"><canvas width="165" height="165" id="sampleLogo15" title="Click a logo color"></canvas><div><div id="header15"></div><div id="tones15"></div><small>Choose a shade, then Apply style or Save favorite.</small></div></div></details>`;
export const readExtras = () =>
  extras(
     {patternColor:el('ink16').checked?el('patternColor16').value:'',...Object.fromEntries(['coHost', 'edgeColor', 'spacing', 'inkPattern'].map((k) => [k, el(k + '15').value]))},
  );
export function setExtras(p) {
  el('ink16').checked=!!p.patternColor;el('patternColor16').value=p.patternColor||'#ffffff';
  for (const [k, v] of Object.entries(extras(p)))if(k!=='patternColor')
    el(k + '15').value = k === 'edgeColor' && !v ? '#dbad4e' : v;
}
export function sampleLogo(preview) {
  const canvas = el('sampleLogo15'),
    source = document.querySelector('img.sheet-logo'),
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  const hex = (parts) => '#' + parts.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
  function chip(box, color, label, action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label + ' ' + color;
    b.style.backgroundColor = color;
    const c = contrast({ color, pattern: 'solid' });
    b.style.color = c.ink;
    if (c.ratio < 4.5) b.style.color = 'black';
    b.onclick = action;
    box.append(b);
  }
  function picked(parts) {
    const tones = el('tones15');
    tones.replaceChildren();
    for (const [name, delta] of [
      ['Darker', -0.28],
      ['Sample', 0],
      ['Lighter', 0.36],
    ]) {
      const c = hex(parts.map((n) => n + (delta < 0 ? n : 255 - n) * delta));
      chip(tones, c, name, () => {
        el('styleColor').value = c;
        el('linkStyle13').checked = false;
        preview();
      });
    }
  }
  const seen = new Set();
  for (const n of document.querySelectorAll(
    '#calendarSheet .weekday-row>*,#calendarSheet h2,#calendarSheet .branchName,.identity h1',
  )) {
    for (const prop of ['color', 'backgroundColor']) {
      const raw = getComputedStyle(n)[prop];
      if (!raw.startsWith('rgb(')) continue;
      const parts = raw.match(/\d+/g).slice(0, 3).map(Number),
        color = hex(parts);
      if (seen.has(color) || seen.size > 4) continue;
      seen.add(color);
      chip(el('header15'), color, 'Header', () => picked(parts));
    }
  }
  el('logo15').ontoggle = async () => {
    if (!el('logo15').open) return;
    picked(rgb(el('styleColor').value));
    try {
      await source.decode();
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 165, 165);
      const factor = 165 / Math.max(source.naturalHeight, source.naturalWidth);
      ctx.drawImage(source, 0, 0, source.naturalWidth * factor, source.naturalHeight * factor);
    } catch {
      canvas.hidden = true;
    }
  };
  canvas.onclick = (ev) => {
    const r = canvas.getBoundingClientRect();
    picked(
      [
        ...ctx.getImageData(
          ((ev.clientX - r.left) * 165) / r.width,
          ((ev.clientY - r.top) * 165) / r.height,
          1,
          1,
        ).data,
      ].slice(0, 3),
    );
  };
}
export function palette15(state, api, items) {
  const prefs = state.doc.settings,
    graph = overlaps15(state.rows),
    locked = new Set(prefs.locks15 || []),
    original = new Map(items.map((i) => [i.seriesKey, styleOf(i)])),
    groups = new Map();
  for (const i of items) {
    if (!i.paint?.name && !(i.program && i.event.info?.program?.styled)) continue;
    const k = styleKey(styleOf(i));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  }
  const list = items.filter((it) => graph.has(it.seriesKey)),
    matches = [...groups].filter(([key, x]) => x.length > 1 || prefs.alias15?.[key]);
  const choices = patterns.flatMap((_, i) =>
    themes.map((t, j) => ({
      ...preset(t),
      pattern: patterns[(i + j) % patterns.length],
      treatment: 'solid',
      place: 'top',
      strength: 42,
    })),
  );
  panel(
    'Overlapping events & legend',
    `<p>Lock a style to keep it. Compare the original and suggested colors for events sharing dates in this view. Only checked suggestions change.</p>
 <div id="overlaps15"></div><h4>Identical swatches</h4><p>A group name merges these labels for this month. Leave blank to keep individual meanings. A changed swatch leaves its group.</p>
 ${matches.map(([key, events], i) => `<label class="pick14"><span data-sample15="${i}"></span> ${events.map((x) => esc(x.event.title)).join(' · ')} <input maxlength="48" data-merge15="${i}" placeholder="Keep separate" value="${esc(prefs.alias15?.[key] || '')}"></label>`).join('') || 'No matching swatches in this view.'}
 <div class="panelActions"><button id="paletteGo15" class="primary">Save locks, legend & checked styles</button><button id="paletteBack15">Back to styles</button></div>`,
    true,
  );
  let proposed;
  const skip = new Set();
  const paint = (b, p) => {
    b.textContent = [themes.find((t) => t[2] === p.color)?.[1] || p.color, p.pattern].join(' · ');
    swatch(b, p);
  };
  matches.forEach(([, group], i) =>
    paint(document.querySelector('[data-sample15="' + i + '"]'), styleOf(group[0])),
  );
  function draw() {
    proposed = suggestions15(graph, original, locked, choices);
    const root = el('overlaps15');
    root.innerHTML =
      list
        .map(
          (it, i) =>
            `<div class="line14"><label><input type="checkbox" data-lock15="${i}" ${locked.has(it.seriesKey) ? 'checked' : ''}> Lock</label><b>${esc(it.event.title)}</b><span></span> → <span></span><label><input type="checkbox" data-use15="${i}" ${locked.has(it.seriesKey) ? 'disabled' : skip.has(it.seriesKey) ? '' : 'checked'}> Use</label></div>`,
        )
        .join('') || 'No events share a date in this view.';
    [...root.children].forEach((row, i) => {
      const k = list[i].seriesKey,
        [a, b] = row.querySelectorAll('span');
      paint(a, original.get(k));
      paint(b, proposed.get(k));
      row.querySelector('[data-lock15]').onchange = (ev) => {
        if (ev.target.checked) locked.add(k);
        else locked.delete(k);
        draw();
      };
      row.querySelector('[data-use15]').onchange = (ev) => {
        if (ev.target.checked) skip.delete(k);
        else skip.add(k);
      };
    });
  }
  draw();
  el('paletteBack15').onclick = () => api.styles();
  el('paletteGo15').onclick = () => {
    if (!api.editable()) return;
    prefs.locks15 = [...locked];
    prefs.alias15 ??= {};
    matches.forEach(([key], i) => {
      const v = document.querySelector('[data-merge15="' + i + '"]').value.trim();
      if (v) prefs.alias15[key] = v;
      else delete prefs.alias15[key];
    });
    for (const it of list)
      if (!locked.has(it.seriesKey) && !skip.has(it.seriesKey))
        api.desk.eventInfo(it, { paint: proposed.get(it.seriesKey) });
    close();
    api.save('event-style');
  };
}
