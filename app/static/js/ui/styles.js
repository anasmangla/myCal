import {patternLabels16,samples16} from './styles16.js';
import {faint16} from './swatch.js';
import {extraFields,readExtras,setExtras,sampleLogo,palette15} from './style15.js';
import {extras} from '../features/style15.js';
import { captureSheet } from './community.js';
import { canvasOf } from './output-tools.js';
import { gameLabel, matchup } from '../features/team-marks.js';
import { paletteDesk, saveFavorite } from './palettes.js';
import { el, esc, panel, close } from './planner.js';
import { series, ordered } from '../features/planning.js';
import { themes, patterns, typeOf, programFor } from '../features/program.js';
import { shortDate, shift } from '../features/schedule.js';
import { swatch, styleOf, preset, rgb, fillTone } from './swatch.js';
const types = {
  local: 'Local events',
  national: 'USA Jamaat',
  academy: 'Tahir Academy',
  nhl: 'Sabres',
  nfl: 'Bills',
};
const opt = (k, v = k) => `<option value="${esc(k)}">${esc(v)}</option>`;
function bands(state, api) {
  const prefs = state.doc.settings,
    all = series(state.rows).filter((x) => x.program),
    ids = all.map((x) => x.seriesKey),
    order = [...new Set([...(prefs.bandOrder || []), ...ids])],
    groups = { ...prefs.parallel };
  if (!all.length) return panel('Banner order', '<p>No multi-day programs in this view.</p>');
  const weeks = [
    ...new Set(
      ordered(state.rows)
        .filter((i) => i.program)
        .map((i) => shift(i.occurrenceDate, -new Date(i.occurrenceDate + 'T12:00Z').getUTCDay())),
    ),
  ];
  const name = (k) => all.find((i) => i.seriesKey === k).event.title;
  panel(
    'Banner order & parallel programs',
    `<p>Drag or use the arrows. Overlapping banners keep the same order through the month.</p><select id="weekBand">${weeks.map((d) => opt(d, shortDate(d) + ' – ' + shortDate(shift(d, 6)))).join('')}</select><div id="sortBands"></div><p>Check two or more programs to share a heading. Their separate lines follow audience filters.</p><div class="panelActions"><input id="headingName" placeholder="Summer camps" maxlength="40"><button id="linkHeading">Assign heading</button><button id="unlinkHeading">Separate</button></div><div class="panelActions"><button id="saveOrder" class="primary">Save month order</button></div>`,
  );
  const selected = new Set();
  function render() {
    const w = el('weekBand').value,
      keys = new Set(
        ordered(state.rows)
          .filter((i) => i.program && i.occurrenceDate >= w && i.occurrenceDate <= shift(w, 6))
          .map((i) => i.seriesKey),
      );
    const list = order.filter((k) => keys.has(k));
    let source;
    const move = (a, b) => {
      if (!a || !b || a === b) return;
      const to = order.indexOf(b);
      order.splice(order.indexOf(a), 1);
      order.splice(to, 0, a);
      render();
    };
    el('sortBands').innerHTML = list
      .map(
        (k, i) =>
          `<div class="sortBand" draggable="true"><label><input type="checkbox" ${selected.has(k) ? 'checked' : ''}> ⠿ ${esc(groups[k] ? groups[k] + ' · ' : '')}${esc(name(k))}</label><button aria-label="Move up">↑</button><button aria-label="Move down">↓</button></div>`,
      )
      .join('');
    [...el('sortBands').children].forEach((n, i) => {
      const k = list[i];
      n.ondragstart = (e) => {
        source = k;
        e.dataTransfer.setData('text/plain', name(k));
      };
      n.ondragover = (e) => e.preventDefault();
      n.ondrop = (e) => {
        e.preventDefault();
        move(source, k);
      };
      n.querySelector('input').onchange = (e) => (e.target.checked ? selected.add(k) : selected.delete(k));
      n.children[1].onclick = () => move(k, list[i - 1]);
      n.children[2].onclick = () => move(k, list[i + 1]);
    });
  }
  el('weekBand').onchange = render;
  render();
  el('linkHeading').onclick = () => {
    const title = el('headingName').value.trim();
    if (selected.size < 2 || !title) return alert('Select two programs and enter a heading.');
    for (const k of selected) groups[k] = title;
    render();
  };
  el('unlinkHeading').onclick = () => {
    for (const k of selected) delete groups[k];
    render();
  };
  el('saveOrder').onclick = () => {
    if (!api.editable()) return;
    Object.assign(prefs, { parallel: groups, bandOrder: order });
    close();
    api.save('banner-order');
  };
}
function simulate(color, mode) {
  const [r, g, b] = typeof color === 'string' ? rgb(color) : color;
  if (mode === 'Tritanopia') return [0.95 * r + 0.05 * g, 0.433 * g + 0.567 * b, 0.475 * g + 0.525 * b];
  if (mode === 'Gray') return Array(3).fill(0.299 * r + 0.587 * g + 0.114 * b);
  if (mode === 'Protanopia') return [0.57 * r + 0.43 * g, 0.56 * r + 0.44 * g, 0.24 * g + 0.76 * b];
  if (mode === 'Deuteranopia') return [0.625 * r + 0.375 * g, 0.7 * r + 0.3 * g, 0.3 * g + 0.7 * b];
  return [r, g, b];
}
function collisions(state, api) {
  panel(
    'Check overlapping styles',
    '<p>Approximate color previews for neighboring or overlapping programs. Different patterns provide another way to distinguish them.</p><select id="simulate">' +
      ['Gray', 'Protanopia', 'Deuteranopia', 'Tritanopia', 'Original'].map((k) => opt(k)).join('') +
      '</select> <small>Red–green · Protanopia or Deuteranopia / Blue–yellow · Tritanopia</small><div id="vision14">Preparing month…</div><div id="similar"></div>',
    true,
  );
  const view = el('vision14');
  let image;
  captureSheet(api.snapshot(api.publicCopy(state.doc, false, false), state.filter), 1)
    .then((r) => canvasOf(r.blob))
    .then((c) => {
      if (view.isConnected) {
        image = c;
        draw();
      }
    })
    .catch((err) => (view.textContent = err.message));
  const draw = () => {
    const root = el('similar'),
      mode = el('simulate').value,
      seen = new Set();
    root.replaceChildren();
    if (image) {
      const c = document.createElement('canvas');
      c.width = image.width;
      c.height = image.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, c.width, c.height),
        a = pixels.data;
      for (let i = 0; i < a.length; i += 4) {
        const [r, g, b] = simulate([a[i], a[i + 1], a[i + 2]], mode);
        a[i] = r;
        a[i + 1] = g;
        a[i + 2] = b;
      }
      ctx.putImageData(pixels, 0, 0);
      view.replaceChildren(c);
    }
    for (const [day, items] of Object.entries(state.rows))
      for (const a of items)
        for (const b of [...items, ...(state.rows[shift(day, 1)] || [])]) {
          if (a.seriesKey === b.seriesKey || !(a.program || a.paint) || !(b.program || b.paint)) continue;
          const pair = [a.seriesKey, b.seriesKey].sort().join('|');
          if (seen.has(pair)) continue;
          seen.add(pair);
          const pa = styleOf(a),
            pb = styleOf(b),
            u = simulate(fillTone(pa), mode),
            v = simulate(fillTone(pb), mode);
          if (Math.hypot(...u.map((val, i) => val - v[i])) > 64 || pa.pattern !== pb.pattern) continue;
          const row = document.createElement('section'),
            proposed = {
              ...pb,
              pattern: pa.pattern === 'dots' ? 'stripes' : 'dots',
              strength: 36,
              place: 'whole',
            };
          row.innerHTML = `<p>${shortDate(day)} · Similar in ${mode}</p><div class="stylePreview"></div><div class="stylePreview"></div><small>Suggested pattern</small><div class="stylePreview"></div><button>Use ${proposed.pattern}</button>`;
          [pa, pb, proposed].forEach((p, i) => {
            const n = row.querySelectorAll('.stylePreview')[i];
            n.textContent = (i ? b : a).event.title;
            swatch(n, {
              ...p,
              treatment: 'solid',
              color: '#' + (i ? v : u).map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''),
            });
          });
          row.querySelector('button').onclick = () => {
            if (!api.editable()) return;
            api.desk.eventInfo(b, { paint: proposed });
            api.save('event-style');
            draw();
          };
          root.append(row);
        }
    if (!root.children.length) root.textContent = 'No similar adjacent styles detected for this preview.';
  };
  el('simulate').onchange = draw;
  draw();
}
export function bindStyles(state, api, selected) {
  let brush, repeat;
  const indicator = document.createElement('button');
  indicator.hidden = true;
  indicator.className = 'brushNotice no-print';
  document.body.append(indicator);
  const off = () => {
    brush = null;
    indicator.hidden = true;
    document.body.classList.remove('painting');
  };
  indicator.onclick = off;
  api.paint = (it, keep = false, p = styleOf(it)) => {
    if (!api.editable()) return;
    brush = p;
    repeat = keep;
    indicator.hidden = false;
    indicator.textContent = (keep ? 'Painting continuously' : 'Paint one event') + ' · Esc to stop';
    document.body.classList.add('painting');
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') off();
    },
    true,
  );
  el('calendarSheet').addEventListener(
    'click',
    (e) => {
      if (!brush) return;
      const key = e.target.closest('[data-key]')?.dataset.key,
        it = ordered(state.rows).find((x) => x.occurrenceKey === key);
      if (!it) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (api.editable()) {
        api.desk.eventInfo(it, { paint: brush });
        api.save('event-paint');
      }
      if (!repeat) off();
    },
    true,
  );
  el('styleDesk').onclick = () => api.styles(selected());
  api.styles = (it, tab) => {
    if (tab === 'bands') return bands(state, api);
    const list = series(state.rows),
      prefs = state.doc.settings;
    const choices = [...themes.map(preset), ...(api.desk.config.customStyles || [])];
    const dialog = panel(
      'Colors & patterns',
      `<div class="panelActions"><button id="pack13">Color sets & venue symbols</button><button id="orderBands">Banner order & headings</button><button id="styleCheck">Check similar styles</button><button id="meanings16">Pattern meanings</button><button id="samples16">Print test strip</button><button id="palette15">Overlap colors &amp; legend</button></div>
 <div class="sample14"><div class="stylePreview" id="small14"></div><div class="stylePreview" id="styleSample"></div></div><small id="edge14"></small>
 <details><summary>Style sources & individual resets</summary><div id="sources14"></div></details>
 <details><summary>Games on the calendar</summary><div id="gameSamples14"></div></details>
 <div class="styleSwatches">${choices.map((p) => `<button>${esc(p.name)}</button>`).join('')}</div>
 <section class="paintFields">
 <label>Legend label<input id="styleName" maxlength="28"></label><label>Color<input id="styleColor" type="color"></label>
 <label>Pattern<select id="stylePattern">${patterns.map((k) => opt(k)).join('')}</select></label>
 <label>Treatment<select id="styleTreatment">${opt('solid', 'Solid') + opt('tint', 'Tint') + opt('outline', 'Outline')}</select></label><label>Placement<select id="stylePlace">${opt('whole', 'Entire bar') + opt('top', 'Top stripe') + opt('left', 'Left tab')}</select></label>
 <label>Size<input id="styleSize" type="range" min="5" max="24"></label><label>Intensity<input id="styleStrength" type="range" min="6" max="55"></label><label title="Patterned edge width, zero uses Placement">Clear text · edge width<input id="styleClearance" type="range" min="0" max="28" value="0"></label>${extraFields}</section>
 <div class="dualHead"><output id="styleContrast"></output><label><input id="linkStyle13" type="checkbox"> Link to named favorite</label></div>
 <div class="panelActions"><button id="keepStyle">☆ Save favorite</button><button id="paintOnce" title="Double-click to paint repeatedly"><i class="bi bi-brush"></i> Paintbrush</button></div>
 <label>Apply to<select id="targetStyle">${it ? opt('one', it.event.title) : ''}${Object.entries(types)
   .map(([k, v]) => opt(k, 'Rule · ' + v))
   .join(
     '',
   )}</select></label><p id="styleCount"></p><div class="panelActions"><button id="resetStyle">Clear override</button><button id="saveStyle" class="primary">Apply style</button></div>`,
    );
    const game =
      Object.values(state.rows).find((list) => list.some((x) => x.event.league) && list.length > 1) ||
      Object.values(state.rows).find((list) => list.some((x) => x.event.league));
    const example = game?.find((x) => x.event.league) || {
      event: { league: 'nhl', title: 'Sabres vs. Bruins', opponent: 'Bruins' },
      when: '7 PM EST',
    };
    const shared = game?.find((x) => !x.event.league)?.event.title || 'Jama’at gathering';
    for (const [look, name] of [
      ['full', 'Full'],
      ['compact', 'Compact'],
      ['quiet', 'Quiet'],
    ]) {
      const b = document.createElement('button');
      b.className = 'game-' + look;
      b.innerHTML =
        '<b>' +
        name +
        ((prefs.gameLook || 'full') === look ? ' ✓' : '') +
        '</b><small>' +
        esc(shared) +
        '</small>' +
        (look === 'quiet' ? '' : matchup(example.event)) +
        esc(example.when) +
        (look === 'full' ? '<br>' : ' · ') +
        esc(gameLabel({ ...example, gameLook: look }));
      b.onclick = () => {
        if (api.editable()) {
          prefs.gameLook = look;
          close();
          api.save('game-detail');
        }
      };
      el('gameSamples14').append(b);
    }
    const props = ['Name', 'Treatment', 'Color', 'Pattern', 'Place', 'Size', 'Strength', 'Clearance'];
    el('pack13').onclick = () => paletteDesk(state, api);
    const read = () => {
      const p = Object.fromEntries(props.map((k) => [k.toLowerCase(), el('style' + k).value]));
      Object.assign(p,readExtras());if (el('linkStyle13').checked) p.link = p.name.trim();
      return p;
    };
    const preview = () => {
      const k = el('targetStyle').value,
        targets =
          k === 'one'
            ? [it]
            : list.filter(
                (i) =>
                  typeOf(i) === k &&
                  !i.event.info?.paint &&
                  !(i.event.info?.program?.styled ?? !!i.event.info?.program?.theme) &&
                  !i.event.color,
              );
      const n = el('styleSample');
      n.textContent = (targets[0] || it || list[0])?.event.title || 'Weekend retreat';
      const current = read(),
        ratio = swatch(n, current),
        small = el('small14');
      small.textContent = 'One day';
      swatch(small, current);
      const narrow =
        +current.clearance || (current.place === 'top' ? 5 : current.place === 'left' ? 12 : 100);
      el('edge14').textContent =
        current.pattern !== 'solid' &&
        (narrow < +current.size * 0.68 || +current.size <= 6 || +current.strength < 11)
          ? 'Fine detail may disappear. Try dots, a wider edge or stronger intensity.'
          : '';
      if(faint16(current))el('edge14').textContent='Pattern may be faint in print. Increase intensity or change the pattern color.';
      const baseline = target.value === 'one' ? prefs.styleRules?.[typeOf(it)] : null;
      const base = baseline?.link ? prefs.linkedStyles?.[baseline.link] || baseline : baseline || choices[0];
      const source =
        target.value !== 'one'
          ? 'Month rule'
          : it.event.info?.paint
            ? 'Event override'
            : it.paint
              ? 'Month rule'
              : it.program
                ? 'Program theme'
                : 'Calendar default';
      el('sources14').innerHTML =
        ['Color', 'Pattern', 'Treatment', 'Place', 'Size', 'Strength', 'Clearance']
          .map((prop) => {
            const key = prop.toLowerCase();
            const value = current[key],
              fav = api.desk.config.customStyles?.find((x) => x.name === current.link);
            const origin =
              fav && String(fav[key] ?? (key === 'treatment' ? 'solid' : 0)) === value
                ? 'Favorite · ' + fav.name
                : String(
                      (target.value === 'one' ? styleOf(it) : prefs.styleRules?.[target.value])?.[key] ??
                        (key === 'treatment' ? 'solid' : 0),
                    ) === value
                  ? source
                  : 'Preview';
            return `<div class="line14"><span>${prop} · ${esc(value)} · ${esc(origin)}</span><button data-prop14="${prop}">Reset ${prop.toLowerCase()}</button></div>`;
          })
          .join('') +
        '<small>Lettering · automatic contrast. Reset copies the ' +
        (baseline ? 'month rule' : 'default') +
        ' value. Apply style to save.</small>';
      for (const b of el('sources14').querySelectorAll('button'))
        b.onclick = () => {
          const prop = b.dataset.prop14;
          el('style' + prop).value = base[prop.toLowerCase()] ?? (prop === 'Treatment' ? 'solid' : 0);
          el('linkStyle13').checked = false;
          preview();
        };

      el('styleContrast').textContent =
        (ratio < 4.5 ? 'Increase edge width or reduce intensity · ' : '') +
        ratio.toFixed(1) +
        ':1 · ' +
        (n.style.color === 'white' ? 'White' : 'Dark') +
        ' text';
      el('styleCount').textContent =
        targets.length +
        (targets.length === 1 ? ' event' : ' events') +
        ' in view · ' +
        (k === 'one' ? 'Applies to the entire event.' : 'Month rule · individual styles stay in place.');
      el('resetStyle').textContent = k === 'one' ? 'Use month rule' : 'Remove rule';
    };
    el('patternColor16').oninput=()=>{el('ink16').checked=true};
    el('meanings16').onclick=()=>patternLabels16(state,api);
    el('samples16').onclick=()=>samples16(state,read);
    el('palette15').onclick=()=>palette15(state,api,list);sampleLogo(preview);
    const fill = (p) => {setExtras(p);
      for (const k of props) el('style' + k).value = p[k.toLowerCase()] ?? (k === 'Treatment' ? 'solid' : 0);
      el('linkStyle13').checked = !!p.link;
      preview();
    };
    dialog.querySelectorAll('.styleSwatches button').forEach((n, i) => {
      swatch(n, choices[i]);
      n.onclick = () => fill(choices[i]);
    });
    const target = el('targetStyle');
    target.onchange = () =>
      fill(target.value === 'one' ? styleOf(it) : prefs.styleRules?.[target.value] || choices[0]);
    dialog.querySelector('.paintFields').oninput = preview;
    el('linkStyle13').onchange = preview;
    target.onchange();
    el('keepStyle').onclick = () => {
      const k = target.value;
      const p = read();
      if (!p.name.trim()) return alert('Name this template.');
      saveFavorite(state, api, p, () => {
        api.styles(it);
        el('targetStyle').value = k;
        [...document.querySelectorAll('.styleSwatches button')]
          .findLast((b) => b.textContent === p.name.trim())
          ?.click();
        el('linkStyle13').checked = !!p.link;
      });
    };
    function canLink(p) {
      if (!p || p.link === undefined) return true;
      const fav = api.desk.config.customStyles?.find((x) => x.name === p.link);
      if (
        !fav ||JSON.stringify(extras(p))!==JSON.stringify(extras(fav))||
        props.some(
          (k) =>
            String(fav[k.toLowerCase()] ?? (k === 'Treatment' ? 'solid' : 0)) !==
            String(p[k.toLowerCase()] ?? 0),
        )
      ) {
        alert('Save the current settings as a named favorite first.');
        return false;
      }
      if (
        prefs.linkedStyles?.[p.link] &&
        JSON.stringify(fav) !== JSON.stringify(prefs.linkedStyles[p.link])
      ) {
        alert('This draft uses an earlier version. Update it with Save favorite or uncheck Link.');
        return false;
      }
      return true;
    }
    let timer;
    el('paintOnce').onclick = (e) => {
      clearTimeout(timer);
      const p = read(),
        keep = e.detail > 1;
      if (!canLink(p)) return;
      timer = setTimeout(
        () => {
          close();
          api.paint(it, keep, p);
        },
        keep ? 0 : 280,
      );
    };
    el('orderBands').onclick = () => bands(state, api);
    el('styleCheck').onclick = () => collisions(state, api);
    function apply(p) {
      if (!api.editable() || !canLink(p)) return;
      if (target.value === 'one') {
        const patch = { paint: p };
        if (!p && it.program)
          patch.program = {
            ...programFor(it.event),
            styled: false,
            theme: it.isUsaJamaat ? 'denim' : 'lagoon',
            pattern: 'solid',
          };
        api.desk.eventInfo(it, patch);
      } else (prefs.styleRules ??= {})[target.value] = p;
      close();
      api.save('event-style');
    }
    el('saveStyle').onclick = () => apply(read());
    el('resetStyle').onclick = () => apply(null);
  };
}
