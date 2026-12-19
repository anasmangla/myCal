import { el, esc, panel, close } from './planner.js';
import { currentMonths, importMonths } from '../storage/indexeddb.js';
import { flushed } from '../storage/persistence.js';
import { waitForServer } from '../storage/cloud.js';
import { makeSchedule, shortDate, shift } from '../features/schedule.js';
import { series, ordered } from '../features/planning.js';
import { typeOf } from '../features/program.js';
import { swatch, styleOf } from './swatch.js';

const packs = {
  Lake: ['#006957', '#204e86', '#723d70', '#202e54', '#933f37'],
  Orchard: ['#315834', '#7b3115', '#663451', '#424835', '#804211'],
  'High contrast': ['#062056', '#43125a', '#00524a', '#361d00', '#700624'],
};
const kinds = ['local', 'national', 'academy', 'nhl', 'nfl'],
  names = ['Local', 'National', 'Academy', 'Sabres', 'Bills'];
const pattern = ['stripes', 'dots', 'double', 'solid', 'stripes'];
const markerList = ['', '■', '●', '◆', '▲', '★', '⬟', '◈', '✚'];
function references(doc, name) {
  return [
    ...doc.events.map((e) => e.info?.paint),
    ...Object.values(doc.settings.presentation || {}).map((r) => r.paint),
    ...Object.values(doc.settings.styleRules || {}),
  ].filter((x) => x?.link === name).length;
}
export async function saveFavorite(state, api, p, done) {
  try {
    const name = p.name.trim();
    if (!name) return alert('Give the style a name.');
    const base = { ...p, name };
    delete base.link;
    await flushed();
    await waitForServer();
    const docs = await currentMonths(),
      linked = [...docs.values()].filter((d) => references(d, name) > 0);
    const save = () =>
      api.desk.settings({
        customStyles: [...(api.desk.config.customStyles || []).filter((o) => o.name !== name), base],
      });
    if (!linked.length) {
      if (save() !== false) done();
      return;
    }
    panel(
      'Update linked style',
      `<h3>${esc(name)}</h3><p>Only checked drafts will receive this change. Approved months stay fixed.</p>${linked.map((d, i) => `<label class="sortBand"><input data-monthstyle="${i}" type="checkbox" ${d.settings.approved ? 'disabled' : 'checked'}> ${esc(d.title)} · ${references(d, name)} uses ${d.settings.approved ? '· Approved' : ''}</label>`).join('')}<div class="panelActions"><button class="primary" id="propagate13">Save favorite & update drafts</button></div>`,
    );
    el('propagate13').onclick = async () => {
      try {
        const selected = [...document.querySelectorAll('[data-monthstyle]:checked')].map(
          (n) => linked[+n.dataset.monthstyle],
        );
        const latest = await currentMonths();
        for (const d of selected) {
          if (latest.get(d.month)?.updatedAt !== d.updatedAt) throw Error('A draft changed. Reopen Styles.');
          (d.settings.linkedStyles ??= {})[name] = base;
        }
        if (save() === false) return;
        if (selected.length) await importMonths(selected);
        await waitForServer();
        close();
        if (selected.some((d) => d.month === state.doc.month)) await api.go(state.doc.month);
        api.notice('Updated favorite · ' + selected.length + ' drafts');
      } catch (err) {
        alert(err.message);
      }
    };
  } catch (err) {
    alert(err.message);
  }
}
export function paletteDesk(state, api) {
  const doc = state.doc,
    prefs = doc.settings;
  const items = ordered(makeSchedule(doc)),
    groups = [...new Set(items.map((x) => shift(x.occurrenceDate, -new Date(x.occurrenceDate).getUTCDay())))];
  const places = [
    ...new Set(
      items
        .flatMap((i) => [i.location, ...(i.sessions || []).map((s) => s.location)])
        .filter((s) => s && s.trim() && !/^(federal holiday|local( jama.at)?|jama.at|https?:.*)$/i.test(s)),
    ),
  ].sort();
  const markers = { ...prefs.symbols },
    old = prefs.originalPalette || prefs.styleRules || {};
  let pack = '';
  panel(
    'Color sets & venue symbols',
    `<p>Choose a set for this month. Individual event styles take priority. Symbols follow venues and the calendar keeps cancellation text.</p>
 <div class="packBar">${['Current', ...Object.keys(packs), 'Original'].map((k) => `<button data-pack="${k}">${k}</button>`).join('')}</div>
 <div class="dualHead"><strong>Sample week</strong><select id="sampleWeek">${groups.map((d) => `<option value="${d}">${shortDate(d)} – ${shortDate(shift(d, 6))}</option>`).join('')}</select></div><div id="weekLook"></div>
 <h3>Venue symbols</h3><div class="symbols13">${places.map((v, i) => `<label>${esc(v)}<select data-symbol="${i}">${markerList.map((m) => `<option value="${m}" ${markers[v] === m ? 'selected' : ''}>${m || 'None'}</option>`).join('')}</select></label>`).join('') || 'Add a venue to assign its symbol.'}</div>
 <div id="symbolLook"></div><div class="panelActions"><button id="applyPack" class="primary">Apply to this month</button></div>`,
    true,
  );
  const rules = () =>
    pack === 'Original'
      ? structuredClone(old)
      : packs[pack]
        ? Object.fromEntries(
            kinds.map((k, i) => [
              k,
              {
                name: names[i],
                color: packs[pack][i],
                pattern: pattern[i],
                size: 10,
                place: 'left',
                strength: 35,
                clearance: 12,
              },
            ]),
          )
        : prefs.styleRules || {};
  const draw = () => {
    const w = el('sampleWeek').value,
      r = rules();
    const preview = makeSchedule({ ...doc, settings: { ...prefs, styleRules: r, symbols: markers } });
    el('weekLook').replaceChildren();
    if (!w) return;
    for (let i = 0; i < 7; i++) {
      const day = shift(w, i),
        box = document.createElement('article');
      box.textContent = shortDate(day);
      for (const it of preview[day] || []) {
        const node = document.createElement('div');
        node.className = 'miniColor';
        node.textContent = [markers[it.location], it.cancelled ? 'Cancelled' : '', it.event.title]
          .filter(Boolean)
          .join(' ');
        if (it.paint || it.program) swatch(node, styleOf(it));
        else node.style.backgroundColor = it.color || '#e4eef3';
        box.append(node);
      }
      el('weekLook').append(box);
    }
    el('symbolLook').textContent = places
      .filter((v) => markers[v])
      .map((v) => markers[v] + ' ' + v)
      .join('   ·   ');
    document
      .querySelectorAll('[data-pack]')
      .forEach((b) => (b.ariaPressed = String((pack || 'Current') === b.dataset.pack)));
  };
  document.querySelectorAll('[data-pack]').forEach(
    (b) =>
      (b.onclick = () => {
        pack = b.dataset.pack;
        draw();
      }),
  );
  document.querySelectorAll('[data-symbol]').forEach(
    (n) =>
      (n.onchange = () => {
        const v = places[n.dataset.symbol];
        if (n.value) markers[v] = n.value;
        else delete markers[v];
        draw();
      }),
  );
  const density = (w) => items.filter((i) => i.occurrenceDate >= w && i.occurrenceDate <= shift(w, 6)).length;
  if (groups.length) el('sampleWeek').value = groups.slice().sort((a, b) => density(b) - density(a))[0];
  el('sampleWeek').onchange = draw;
  draw();
  el('applyPack').onclick = () => {
    if (!api.editable()) return;
    if (packs[pack]) prefs.originalPalette ??= structuredClone(old);
    prefs.styleRules = rules();
    if (pack === 'Original') delete prefs.originalPalette;
    prefs.symbols = markers;
    close();
    api.save('month-palette');
  };
}
export function lowInk(sheet) {
  sheet.classList.add('lowInk13');
  for (const n of sheet.querySelectorAll(
    '.day-cell,.programBand,.observance13,.programDay,.event-chip,.styleLegend span,.keyRow,.keyNumber,.weekday-row>*',
  )) {
    const pattern =
      ['stripes', 'dots', 'double'].find((k) => n.classList.contains('motif-' + k)) ||
      n.dataset.motif ||
      'solid';
    n.style.setProperty('background', '#fff', 'important');
    n.style.setProperty('color', '#142632', 'important');
    n.style.setProperty('--programColor', '#142632');
    n.style.setProperty('--programTint', '#fff');
    if (!n.matches('.day-cell,.weekday-row>*')) {
      n.style.setProperty('border', '1px solid #70808a', 'important');
      n.style.setProperty(
        'border-left',
        `4px ${{ dots: 'dotted', double: 'double', stripes: 'dashed' }[pattern] || 'solid'} #213344`,
        'important',
      );
    }
  }
}
