import { currentMonths } from '../storage/indexeddb.js';
import { prior, canvasOf, windowFor } from './output-tools.js';
import { el, esc, close } from './planner.js';
import { addresses, makeSchedule, shortDate, labelFor } from '../features/schedule.js';
import { ordered, changesSince, describe } from '../features/planning.js';
import { expandDay } from '../features/program.js';
import { mapUrl } from './print-geometry.js';
import { verify, scaled } from './verification.js';
import { captureSheet } from './community.js';
export function chooseBreak(it, opts, change) {
  const name = it.short || it.event.title,
    key = it.occurrenceKey,
    words = name.trim().split(/\s+/);
  const d = windowFor(
    'Set a line break for this export',
    `<p>${esc(name)} · ${shortDate(it.occurrenceDate)}</p><div id="wrapChoices">${
      words
        .slice(0, -1)
        .map(
          (w, i) =>
            `<button data-after="${i + 1}">${esc(words.slice(0, i + 1).join(' '))} ↵<br>${esc(words.slice(i + 1).join(' '))}</button>`,
        )
        .join('') || 'This title is one word.'
    }</div><button id="clearBreak">Automatic wrapping</button>`,
  );
  const use = (after) => {
    opts.wraps ??= {};
    if (!after) delete opts.wraps[key];
    else opts.wraps[key] = { words, after, title: name, place: it.location || '' };
    d.close();
    change();
  };
  d.querySelectorAll('[data-after]').forEach((b) => (b.onclick = () => use(+b.dataset.after)));
  el('clearBreak').onclick = () => use(0);
}
export async function weeklyFiles(c, api, opts, name, review = false) {
  const all = Object.keys(c.result.rects),
    out = [];
  for (let i = 0; i < all.length; i += 7) {
    const weekDays = all.slice(i, i + 7),
      dates = weekDays.filter((s) => s.startsWith(c.copy.month));
    if (!dates.length) continue;
    const skipped = opts.omitWeeks14?.[c.filter]?.includes(dates[0]);
    if (!review && skipped) continue;
    const weekLabel = shortDate(dates[0]) + ' – ' + shortDate(dates.at(-1)),
      doc = { ...c.copy, weekDays };
    const opt = { ...opts, weekDays, weekLabel, heights: [], corner: false, approvedMaps: {} };
    let shot = await captureSheet(api.snapshot(doc, c.filter), 3, opts.gray, opt);
    if (shot.clipped.length)
      shot = await captureSheet(api.snapshot(doc, c.filter), 3, opts.gray, { ...opt, weekHeight: 816 });
    const issues = verify(doc, c.filter, shot);
    if (review) {
      if (shot.clipped.length) issues.push('Check fit on ' + shot.clipped.map(shortDate).join(', '));
      if (
        !shot.inventory.singles.length &&
        !shot.inventory.bands.length &&
        !dates.some((k) => doc.cells[k]?.plainText || doc.cells[k]?.attachments?.length)
      )
        issues.push('No events or notes');
      const words = shot.targets
        .map((r) => r.fullText)
        .join(' ')
        .toLowerCase()
        .replace(/\s/g, '');
      for (const x of ordered(makeSchedule(doc, c.filter))) {
        if (x.event.league || x.program?.continuation || x.event.labels?.[x.dayNumber - 1]) continue;
        if (!words.includes((x.short || labelFor(x.event)).toLowerCase().replace(/\s/g, '')))
          issues.push('Check title · ' + x.event.title);
      }
    }
    if (!review && issues.length) throw Error(weekLabel + ' · ' + issues.join(' / '));
    if (!review && shot.clipped.length) throw Error('Check fit on ' + shot.clipped.map(shortDate).join(', '));
    out.push({
      dates,
      weekLabel,
      issues: [...new Set(issues)],
      skipped,
      name: name + '-week-' + String(i / 7 + 1).padStart(2, '0') + '-' + dates[0] + '.png',
      blob: (await scaled(shot, opts.cap)).blob,
    });
  }
  if (!review && !out.length) throw Error('Include at least one weekly image.');
  return out;
}
function locations(p, opts, change) {
  const venues = [
    ...new Set(
      p.snap.rows
        .map((x) => x.place)
        .filter(
          (v) =>
            v?.trim() &&
            !/^(federal holiday|local( jama.at)?|jama.at|webinar|zoom( meeting)?|online|virtual|tba|https?:.*)$/i.test(
              v,
            ),
        ),
    ),
  ].sort();
  const d = windowFor(
    'Public map links · PDF only',
    `<p>Approve individual public destinations for this export. Only printed names are linked. Each preview opens Google Maps.</p>
 ${venues.map((v, i) => `<div class="mapRow13"><label><input type="checkbox" data-map="${i}" ${opts.approvedMaps?.[v] ? 'checked' : ''}> ${esc(v)}</label><input type="text" maxlength="200" aria-label="Public address" placeholder="Public street address" value="${esc(opts.approvedMaps?.[v] || addresses({ location: v })[0]?.address || '')}"><a target="_blank" rel="noopener noreferrer">Preview map ↗</a></div>`).join('') || '<p>No public venues in this audience.</p>'}
 <button id="useMaps">Use approved links</button>`,
  );
  const approved = { ...opts.approvedMaps };
  d.querySelectorAll('[data-map]').forEach((b) => {
    const v = venues[+b.dataset.map],
      row = b.closest('.mapRow13'),
      a = row.querySelector('a'),
      input = row.querySelector('[type=text]');
    function sync() {
      const addr = input.value.trim();
      b.disabled = !addr || /:\/\/|@|[<>]/.test(addr);
      a.hidden = b.disabled;
      a.href = mapUrl(addr);
      if (b.disabled) b.checked = false;
      if (b.checked) approved[v] = addr;
      else delete approved[v];
    }
    input.oninput = () => {
      b.checked = false;
      sync();
    };
    b.onchange = sync;
    sync();
  });
  el('useMaps').onclick = () => {
    opts.approvedMaps = approved;
    d.close();
    change();
  };
}
async function sizeProof(p) {
  const dates = Object.keys(p.result.rects).filter((k) => k.startsWith(p.copy.month));
  const load = (d) => p.snap.rows.filter((r) => r.day === d).length;
  const d = windowFor(
    'Sharing size · one image pixel per screen pixel at 100% browser zoom',
    `<div class="compareButtons"><select id="source13"><option>PNG</option><option>PDF page image</option></select><label>Width <input id="pixels13" type="number" min="320" max="4500" value="1080"> px</label><select id="crop13"><option value="">Whole month</option>${dates
      .sort((a, b) => load(b) - load(a))
      .map((x) => `<option value="${x}">${shortDate(x)} · ${load(x)} entries</option>`)
      .join('')}</select></div><div id="actual13"><canvas></canvas></div>`,
  );
  const c = d.querySelector('canvas');
  let input;
  async function select() {
    input = await canvasOf(el('source13').selectedIndex ? p.full : p.blob);
    if (d.open) draw();
  }
  function draw() {
    if (!input || !d.open) return;
    const w = Math.max(320, Math.min(+el('pixels13').value || 1080, 4500)),
      h = Math.round((w * input.height) / input.width),
      r = (el('source13').selectedIndex ? p.pdfPage : p.result).rects[el('crop13').value];
    const x = r ? Math.round((w * parseFloat(r.left)) / 100) : 0,
      y = r ? Math.round((h * parseFloat(r.top)) / 100) : 0;
    c.width = r ? Math.round((w * parseFloat(r.width)) / 100) : w;
    c.height = r ? Math.round((h * parseFloat(r.height)) / 100) : h;
    c.getContext('2d').drawImage(input, -x, -y, w, h);
  }
  el('pixels13').onchange = draw;
  el('source13').onchange = select;
  el('crop13').onchange = draw;
  await select();
}
async function omissions(state, api, p) {
  const old = await prior(state, p),
    doc = state.doc;
  const full = ordered(
    makeSchedule({
      ...doc,
      proofLeagues: ['nhl', 'nfl'],
      settings: { ...doc.settings, showUsaJamaat: true, hiddenMeta: {} },
    }),
  ).flatMap(expandDay);
  const visible = ordered(makeSchedule({ ...doc, proofLeagues: p.copy.proofLeagues })).flatMap(expandDay);
  const matches = (x, a) =>
    (x.event.info?.origin || x.seriesKey) + (x.sessionId ? '~' + x.sessionId : '') === a.key;
  const saved = await currentMonths();
  const list = changesSince(old.snap.rows, p.snap.rows)
    .filter((x) => x.kind === 'Removed' || (x.b && x.a && x.a.day !== x.b.day))
    .map(({ a, b }) => {
      const it =
        full.find((t) => matches(t, a) && t.occurrenceDate === (b?.day || a.day)) ||
        full.find((t) => matches(t, a));
      const hidden = it && !visible.some((t) => t.occurrenceKey === it.occurrenceKey);
      const other =
        !it &&
        [...saved.values()].flatMap((m) => m.events).find((e) => e.id === a.key || e.info?.origin === a.key);
      const reason = b
        ? 'Moved to ' + shortDate(b.day)
        : !it
          ? other
            ? 'Changed range or moved · ' + other.startDate + ' – ' + other.endDate
            : 'Removed from the calendar or source'
          : it.event.visibility === 'private' || it.session?.private
            ? 'Now private'
            : hidden
              ? it.event.league || (it.isUsaJamaat && doc.settings.showUsaJamaat === false)
                ? 'Layer switched off'
                : 'Hidden entry'
              : it.occurrenceDate !== a.day
                ? 'Date removed or moved'
                : 'Different audience or public visibility';
      return { a, it, hidden, reason, other };
    });
  const d = windowFor(
    'Missing from this copy · ' + p.filter,
    `<p>Compared with ${esc(old.file.name)} · ${old.kind.toUpperCase()} · ${list.length} dates to check</p>${list.map(({ a, reason }, i) => `<div class="sortBand"><label><input type="checkbox"> ${esc(describe(a))}<br><strong>${esc(reason)}</strong></label><button data-review13="${i}">Review</button></div>`).join('') || 'All previous dates accounted for.'}`,
  );
  d.querySelectorAll('[data-review13]').forEach(
    (b) =>
      (b.onclick = () => {
        const { it, hidden, reason, other } = list[+b.dataset.review13];
        d.close();
        if (reason === 'Layer switched off' && it.event.league) {
          el(it.event.league === 'nhl' ? 'copyNhl' : 'copyNfl').focus();
          return;
        }
        if (hidden) {
          close();
          if (reason === 'Hidden entry') el('hiddenBtn').click();
          else el('usaJamaatToggle')?.focus();
          return;
        }
        if (other) {
          close();
          api.go(other.startDate.slice(0, 7));
          return;
        }
        if (!it) {
          el('editionDiff').click();
          return;
        }
        if (!api.editable()) return;
        close();
        api.edit(it, 'all');
      }),
  );
}
export function bindPress(state, api, opts, get, change) {
  for (const [k, fn] of Object.entries({
    maps13: (p) => locations(p, opts, change),
    size13: sizeProof,
    omissions13: (p) => omissions(state, api, p),
  })) {
    el(k).onclick = async () => {
      const p = get();
      if (!p) return;
      try {
        await fn(p);
      } catch (e) {
        alert(e.message);
      }
    };
  }
}
