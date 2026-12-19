import { esc } from './planner.js';
import { groupChoices } from './desk16.js';
import { shortDate, clock } from '../features/schedule.js';
import { splitRows, joinRows } from '../features/program-tools.js';
import { patterns } from '../features/program.js';
import { exchange16, recalc16, makeup16, shade16 } from '../features/session16.js';
import { swatch } from './swatch.js';
export function sessionTools16(q, show, rows, e, date, n, commit) {
  const dates = Array.from({ length: n }, (_, i) => i);
  const select = (id, values, selected = 0) =>
    `<select id="${id}">${values.map((v, i) => `<option value="${i}" ${i === selected ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  const pick = (id, i) =>
      select(
        id,
        dates.map((k) => shortDate(date(k))),
        i,
      ),
    val = (id) => q('#' + id).value,
    num = (id) => +val(id);
  const names = (d) =>
    splitRows(d).map(
      (x, i) =>
        i + 1 + ' · ' + [x.track, x.activity || e.title, x.venue || e.location].filter(Boolean).join(' · '),
    );
  const safe = (f) => () => {
    try {
      q('#warn13').textContent = '';
      f();
    } catch (err) {
      q('#warn13').textContent = err.message;
    }
  };
  const act = (id, f) => (q('#' + id).onclick = safe(f));
  const go = (next) => {
    const result = recalc16(next, e);
    if (result.notes.length && !confirm(result.notes.join('\n') + '\nKeep these overlapping sessions?'))
      return;
    commit(result.next);
  };
  act('stages16', () => {
    const phases = [
      ...new Map(
        Object.values(rows())
          .filter((d) => d.phase16)
          .map((d) => [d.phase16.name, d.phase16]),
      ).values(),
    ];
    show(
      `<div class="plan16"><b>Phase</b> ${select('phase16', ['New phase', ...phases.map((p) => p.name)])}<input id="phaseName16" maxlength="40" placeholder="Orientation"> From ${pick('phaseFrom16')} to ${pick('phaseEnd16', n - 1)} <input id="base16" type="color" value="${esc(phases[0]?.base || '#006858')}"><div id="shades16" class="row16"></div><button id="setPhase16">Apply phase</button> <button id="removePhase16">Clear selected dates</button></div>`,
    );
    const sample = () => {
      const k = num('phase16') - 1,
        all = phases.map((p) => p.name);
      all[k < 0 ? all.length : k] = val('phaseName16').trim() || 'New phase';
      const box = q('#shades16');
      box.replaceChildren();
      all.forEach((name, i) => {
        const b = document.createElement('span');
        b.textContent = name;
        swatch(b, { pattern: 'solid', color: shade16(val('base16'), i) });
        b.style.setProperty('border-bottom', '3px solid ' + val('base16'), 'important');
        box.append(b);
      });
    };
    q('#phase16').onchange = () => {
      const p = phases[num('phase16') - 1],
        range = dates.filter((k) => p && rows()[k]?.phase16?.name === p.name);
      q('#phaseName16').value = p?.name || '';
      q('#phaseFrom16').value = range[0] ?? 0;
      q('#phaseEnd16').value = range.at(-1) ?? n - 1;
      sample();
    };
    q('#base16').oninput = q('#phaseName16').oninput = sample;
    sample();
    function apply(clear) {
      const next = structuredClone(rows()),
        name = val('phaseName16').trim(),
        a = num('phaseFrom16'),
        b = num('phaseEnd16'),
        k = num('phase16') - 1,
        base = val('base16');
      if (b < a || (!clear && !name)) throw Error('Check phase name and date order.');
      const index = phases.findIndex((p) => p.name === name);
      if (!clear && index >= 0 && k !== index) throw Error('Select the existing phase to change its dates.');
      for (const i of dates) {
        const d = next[i] || {},
          prev = d.phase16;
        if (prev && !clear) {
          const pos = phases.findIndex((p) => p.name === prev.name);
          if (k === pos) delete d.phase16;
          else d.phase16 = { ...prev, base, color: shade16(base, pos) };
        }
        if (i >= a && i <= b) {
          if (clear) delete d.phase16;
          else d.phase16 = { name, base, color: shade16(base, k < 0 ? phases.length : k) };
          next[i] = d;
        }
      }
      go(next);
    }
    act('setPhase16', () => apply(false));
    act('removePhase16', () => apply(true));
  });
  act('windows16', () => {
    const slots = dates.filter(
      (i) => !rows()[i]?.gap && !rows()[i]?.private && !rows()[i]?.cancelled && !rows()[i]?.sessionCancelled,
    );
    if (!slots.length) throw Error('Choose an active public date first.');
    const first = slots[0],
      last = slots.at(-1);
    const fields = [
      ['Arrival', first],
      ['Pickup', last],
    ];
    show(
      `<div class="plan16">${fields
        .map(([key, i]) => {
          const w = rows()[i]?.window16?.[key] || {};
          return `<div class="row16"><b>${key} · ${shortDate(date(i))}</b> <input type="time" id="${key}Start" value="${esc(w.startTime)}"> to <input type="time" id="${key}End" value="${esc(w.endTime)}"> <input id="${key}Note" value="${esc(w.note)}" placeholder="Itinerary instructions" maxlength="120"></div>`;
        })
        .join(
          '',
        )}<small>Clear the times to remove a window. Program hours stay separate.</small><button id="setWindows16">Apply windows</button></div>`,
    );
    act('setWindows16', () => {
      const next = structuredClone(rows());
      Object.values(next).forEach((d) => delete d.window16);
      for (const [key, i] of fields) {
        const startTime = val(key + 'Start'),
          endTime = val(key + 'End'),
          note = val(key + 'Note').trim();
        if (!startTime && !endTime && !note) continue;
        if (!startTime || endTime <= startTime)
          throw Error('Choose a start and later finish for ' + key.toLowerCase() + '.');
        const d = (next[i] ||= {});
        (d.window16 ||= {})[key] = { startTime, endTime, note };
      }
      go(next);
    });
  });
  act('edge16', () => {
    const options = patterns.slice(1);
    show(
      `<div class="plan16">From ${pick('edgeFrom16')} through ${pick('edgeEnd16')} ${select('edgeType16', options)} <input id="edgeName16" placeholder="Library" maxlength="16"> <button id="setEdge16">Mark dates</button> <button id="clearEdge16">Clear marks</button></div>`,
    );
    const apply = (clear) => {
      const next = structuredClone(rows()),
        label = val('edgeName16').trim();
      if (num('edgeEnd16') < num('edgeFrom16') || (!clear && !label))
        throw Error('Choose dates in order and a short label.');
      for (let i = num('edgeFrom16'); i <= num('edgeEnd16'); i++) {
        const d = (next[i] ||= {});
        if (clear) delete d.accent16;
        else d.accent16 = { label, pattern: options[num('edgeType16')] };
      }
      go(next);
    };
    act('setEdge16', () => apply(false));
    act('clearEdge16', () => apply(true));
  });
  const summary = (days, i) =>
    days[i]?.gap
      ? 'Break'
      : splitRows(days[i])
          .map((s, j) =>
            [
              s.fixed ? 'Fixed' : '',
              s.cancelled ? 'Cancelled' : '',
              clock(
                { startTime: s.start || e.startTime, endTime: s.end || (!s.start ? e.endTime : '') },
                date(i),
              ),
              names(days[i])[j],
              s.audience,
              ...(s.also16 || []),
            ]
              .filter(Boolean)
              .join(' · '),
          )
          .join('\n');
  act('agenda16', () => {
    show(
      `<div class="plan16">Drag one agenda over another or choose dates. Fixed bookings stay in place.<div class="cards16">${dates.map((i) => `<button draggable="true" data-day16="${i}"><b>${shortDate(date(i))}</b>${esc(summary(rows(), i))}</button>`).join('')}</div>${pick('firstCard16')} ↔ ${pick('secondCard16', Math.min(n - 1, 1))} <button id="previewCards16">Preview exchange</button><div id="cardsResult16"></div></div>`,
    );
    const reset = () => q('#cardsResult16').replaceChildren();
    q('#firstCard16').onchange = q('#secondCard16').onchange = reset;
    act('previewCards16', () => {
      reset();
      const a = num('firstCard16'),
        b = num('secondCard16'),
        next = exchange16(rows(), a, b);
      q('#cardsResult16').innerHTML =
        [a, b].map((i) => `<p><b>${shortDate(date(i))}</b><br>${esc(summary(next, i))}</p>`).join('') +
        '<button id="applyCards16">Swap agendas</button>';
      act('applyCards16', () => go(next));
    });
    let from;
    q('.cards16')
      .querySelectorAll('button')
      .forEach((b) => {
        b.ondragstart = (ev) => {
          from = b.dataset.day16;
          ev.dataTransfer.setData('text/plain', from);
        };
        b.ondragover = (ev) => ev.preventDefault();
        b.ondrop = (ev) => {
          ev.preventDefault();
          if (from == null) return;
          q('#firstCard16').value = from;
          q('#secondCard16').value = b.dataset.day16;
          q('#previewCards16').click();
          from = null;
        };
      });
  });
  act('links16', () => {
    show(
      `<div class="plan16">Date ${pick('linkDay16')} Session <span id="choose16"></span><div id="action16"></div></div>`,
    );
    const draw = () => {
      const i = num('linkDay16'),
        d = rows()[i],
        list = splitRows(d);
      q('#choose16').innerHTML = select('target16', names(d));
      const refresh = () => {
        const j = num('target16'),
          x = list[j],
          link = x.after16;
        q('#action16').innerHTML = d?.gap
          ? 'Choose a scheduled day.'
          : `<div class="row16">Start <input id="gap16" type="number" min="0" max="1440" value="${+link?.gap || 0}"> min after ${select('anchor16', names(d), link ? list.findIndex((y) => y.uid16 === link.id) : j ? 0 : 1)} ends. Duration <input id="duration16" type="number" min="1" max="1440" value="${+link?.duration || 60}"> min <button id="tie16">Link start</button> <button id="untie16">Unlink</button></div><div class="row16">Shared by ${groupChoices([x.audience, ...(x.also16 || [])])}<button id="share16">Set groups</button></div><div class="row16">Cancel and move to ${pick('replaceDay16', i + 1 < n ? i + 1 : 0)}<button id="replace16">Schedule makeup</button></div>`;
        if (d?.gap) return;
        const update = (change) => {
          const next = structuredClone(rows()),
            items = splitRows(next[i]);
          change(items[j], items);
          next[i] = joinRows(items, next[i]);
          go(next);
        };
        act('tie16', () =>
          update((row, items) => {
            const anchor = items[num('anchor16')];
            if (
              !anchor ||
              num('anchor16') === j ||
              !val('duration16') ||
              !q('#duration16').checkValidity() ||
              !q('#gap16').checkValidity()
            )
              throw Error('Select another session and valid minutes.');
            row.after16 = {
              id: (anchor.uid16 ||= crypto.randomUUID()),
              gap: num('gap16'),
              duration: num('duration16'),
            };
          }),
        );
        act('untie16', () => update((row) => delete row.after16));
        act('share16', () =>
          update((row) => {
            const groups = [...q('#action16').querySelectorAll('input:checked')].map((n) => n.value);
            row.audience = groups.shift() || '';
            row.also16 = groups;
          }),
        );
        act('replace16', () => go(makeup16(rows(), i, j, num('replaceDay16'))));
      };
      q('#target16').onchange = refresh;
      refresh();
    };
    q('#linkDay16').onchange = draw;
    draw();
  });
}
