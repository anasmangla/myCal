import { el, esc, panel, close } from './planner.js';
import { normalizeEvent } from '../models/event-model.js';
import { makeSchedule, shortDate, today, shift } from '../features/schedule.js';
import { conflictDate, importRows, updatedFields, scopeRule, configureRules } from '../features/month14.js';
import { simpleUSHolidays } from './calendar-renderer.js';
import { currentMonths } from '../storage/indexeddb.js';
import { validDay } from '../features/planning.js';
const click = (id, fn) => (el(id).onclick = fn);
const action = (id, text) => `<button class="primary" id="${id}">${text}</button>`;
const line = (h, b) => `<div class="line14"><div>${h}</div><div>${b}</div></div>`;
const pick = (id, i, v, label, checked = false) =>
  `<label class="pick14"><input type="checkbox" data-${id}="${i}" value="${v}" ${checked ? 'checked' : ''}> ${esc(label)}</label>`;
const save = (api, why) => {
  close();
  api.save(why);
};
export async function holidayPreview(state, rows, preview) {
  const latest = await currentMonths(),
    holidays = new Map(),
    blocked = new Map(),
    months = new Set(rows.flatMap((r) => [r.day.slice(0, 7), shift(r.day, 32).slice(0, 7)]));
  for (const m of months) {
    for (const [d, name] of simpleUSHolidays(...m.split('-').map(Number))) holidays.set(d, name);
    const doc = m === state.doc.month ? state.doc : latest.get(m);
    if (doc)
      for (const [day, items] of Object.entries(makeSchedule(doc))) {
        const stop = items.find(
          (it) =>
            /no classes|break|no national or local events/i.test(it.event.title) ||
            (it.program?.strip && it.cancelled),
        );
        if (stop) blocked.set(day, stop.event.title);
      }
    for (const e of doc?.events || [])
      for (const [k, x] of Object.entries(e.info?.program?.days || {}))
        if (x.gap) blocked.set(shift(e.startDate, +k), 'Break · ' + e.title);
  }
  const matches = rows.map((r) => conflictDate(r.day, holidays, blocked));
  if (!matches.some(Boolean)) return preview(rows);
  panel(
    'Holiday and break choices',
    `<p>Choose how to handle the highlighted dates, then review the complete list.</p>${rows
      .map((r, i) => {
        const c = matches[i];
        return line(
          '<b>' + r.day + '</b> · ' + esc(c?.reason || r.title),
          c
            ? `<select data-conflict="${i}"><option value="">Skip</option><option value="${r.day}">Keep date</option>${c.next ? `<option value="${c.next}">Move to ${c.next}</option>` : ''}</select>`
            : 'Keep',
        );
      })
      .join('')}<div class="panelActions">${action('resolve14', 'Review selected dates')}</div>`,
  );
  click('resolve14', () => {
    const next = rows
      .map((r, i) => ({
        ...r,
        day: matches[i] ? document.querySelector('[data-conflict="' + i + '"]').value : r.day,
      }))
      .filter((r) => r.day);
    if (!next.length) return alert('Keep at least one date.');
    if (new Set(next.map((x) => x.day)).size !== next.length)
      return alert('Two dates coincide. Choose another option.');
    preview(next);
  });
}

export function bindMonthly(state, api) {
  const { config, settings, personalize } = api.desk;
  const rules = () => config.exclusions14 || [];
  configureRules(rules());
  api.rules14 = () => structuredClone(rules());
  api.tools.removed14 = () => {
    const doc = state.doc,
      deleted = doc.settings.removed14 || [];
    panel(
      'Deleted events · ' + doc.month,
      `<p>Restore one of the last 150 local deletions from this month. Hidden sources are available under Hidden items.</p>${deleted.map(({ event: e, at }, i) => line(`<b>${esc(e.title)}</b> · ${e.startDate}${e.endDate !== e.startDate ? ' – ' + e.endDate : ''}<small>Deleted ${esc(new Date(at).toLocaleString('en-US', { timeZone: 'America/New_York', timeZoneName: 'short' }))}</small>`, `<button data-restore14="${i}">Restore</button>`)).join('') || '<p>No deleted events.</p>'}`,
    );
    document.querySelectorAll('[data-restore14]').forEach(
      (b) =>
        (b.onclick = () => {
          if (!api.editable()) return;
          const i = +b.dataset.restore14,
            e = structuredClone(deleted[i].event);
          if (doc.events.some((x) => x.id === e.id)) return alert('That event has already been restored.');
          if (
            doc.events.some(
              (x) => x.title === e.title && x.startDate === e.startDate && x.startTime === e.startTime,
            ) &&
            !confirm('A similar entry exists. Restore another copy?')
          )
            return;
          doc.events.push(e);
          deleted.splice(i, 1);
          save(api, 'event-restore');
        }),
    );
  };
  api.tools.exclusions14 = (it) => {
    const key = it?.event?.info?.importKey || it?.seriesKey || '';
    const day = it?.occurrenceDate || state.doc.month + '-01';
    panel(
      'Exclusions · drafts and imports',
      `<p>Match a national or team series ID, or an organizer list name and ID such as Summer / 17. Approved editions stay fixed. Removing the rule reveals the source again.</p>
 <div class="fields14"><label>Exact source ID<input id="excludeKey14" value="${esc(key)}"></label><label>From<input type="date" id="ruleDay14" value="${day}"></label><label>Scope<select id="scope14"><option value="day">Only this date</option><option value="year">Calendar year</option><option value="series">This series going forward</option></select></label><label>Series expiry · optional<input type="date" id="until14"></label></div>
 <label>Keep these dates · YYYY-MM-DD separated by commas<input id="except14" style="width:100%"></label>
 <div class="panelActions">${action('addEx14', 'Save exclusion')}</div>${rules()
   .map((r, i) =>
     line(
       `<b>${esc(r.name)}</b> · ${esc(r.key)}<small>${esc(r.start)} – ${esc(r.until || 'No expiry')} ${r.except?.length ? ' · Keep ' + esc(r.except.join(', ')) : ''}</small>`,
       `<button data-rmex14="${i}">Remove rule</button>`,
     ),
   )
   .join('')}`,
      true,
    );
    function store(list) {
      if (settings({ exclusions14: list })) {
        configureRules(list);
        close();
        api.draw();
      }
    }
    click('addEx14', () => {
      try {
        const rule = scopeRule(
          el('excludeKey14').value,
          it?.event.title || 'Imported event',
          el('ruleDay14').value,
          el('scope14').value,
          el('until14').value,
          el('except14')
            .value.split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        );
        store([...rules(), rule]);
      } catch (e) {
        alert(e.message);
      }
    });
    document
      .querySelectorAll('[data-rmex14]')
      .forEach((b) => (b.onclick = () => store(rules().filter((_, i) => i !== +b.dataset.rmex14))));
  };
  api.tools.revised14 = () => {
    const doc = state.doc;
    panel(
      'Revised organizer list',
      `<p>Paste rows from a spreadsheet for ${esc(doc.title)}. Use tab-separated columns in this order.</p><strong>ID · YYYY-MM-DD · Start · Title · Venue</strong>
 <p>Use the same list name and IDs each month. The ID and venue are optional. A blank start means all day. Additions are public unless you select Private.</p><label>List name<input id="source14" value="${esc(config.lastList14 || 'Local')}"></label><textarea id="incoming14" rows="7" style="width:100%" placeholder="17&#9;${doc.month}-10&#9;6 PM&#9;Family gathering&#9;Masjid Mahdi"></textarea>
 <div class="panelActions">${action('match14', 'Match to this month')}</div>`,
      true,
    );
    click('match14', () => {
      const source = el('source14').value.trim();
      if (!source) return alert('Name the source list.');
      let result;
      try {
        result = importRows(el('incoming14').value, doc, source);
      } catch (e) {
        return alert(e.message);
      }
      const { rows, missing } = result;
      panel(
        'Review incoming changes',
        `<p>Uncertain matches start on Hold. For an update, check each field to accept. Styles, notes and privacy stay local. Missing entries stay in place.</p>
 ${rows.map((r, i) => line(`<b>${esc(r.title)}</b> · ${esc(r.id || 'No ID')}<small>${esc([r.day, r.time || 'All day', r.location].filter(Boolean).join(' · '))}</small><div id="fields14${i}"></div>`, r.blocked ? '<b>Excluded by rule</b>' : `<select data-match14="${i}"><option value="">Hold</option><option value="+">Add public</option><option value="-">Add private</option>${[...new Set([r.found, ...r.similar, ...doc.events].filter(Boolean))].map((e) => `<option value="${esc(e.id)}" ${r.exact && e === r.found ? 'selected' : ''}>Update ${esc(e.title)} · ${e.startDate} ${esc(e.startTime)}</option>`).join('')}</select>`)).join('')}
 ${missing.map((e) => line('<b>' + esc(e.title) + '</b> · ' + e.startDate, 'Missing · Keep local')).join('')}
 <div class="panelActions">${action('applyList14', 'Apply selected changes')}</div>`,
        true,
      );
      const selects = [...document.querySelectorAll('[data-match14]')];
      for (const sel of selects) {
        sel.onchange = () => {
          const i = +sel.dataset.match14,
            r = rows[i],
            e = doc.events.find((x) => x.id === sel.value),
            box = el('fields14' + i);
          if (!e) {
            box.textContent =
              r.found && !sel.value
                ? 'Possible match · ' + r.found.title + ' · ' + r.found.startDate
                : r.similar.length && !sel.value
                  ? 'Several possible matches · choose an event'
                  : '';
            return;
          }
          const diff = [
            ['day', e.startDate],
            ['time', e.startTime],
            ['title', e.title],
            ['location', e.location],
          ].filter(([k, v]) => r[k] !== undefined && r[k] !== v);
          box.innerHTML =
            diff
              .map(([k, v]) => pick('incoming', i, k, (v || 'Blank') + ' → ' + (r[k] || 'Blank')))
              .join('') || 'No field changes';
        };
        sel.onchange();
      }
      click('applyList14', () => {
        if (!api.editable()) return;
        const plan = [],
          used = new Set();
        try {
          for (const sel of selects) {
            if (!sel.value) continue;
            const i = +sel.dataset.match14,
              r = rows[i],
              e = doc.events.find((x) => x.id === sel.value);
            if (e && used.has(e.id)) throw Error('Two rows point to ' + e.title + '. Check the matches.');
            if (r.id && doc.events.some((x) => x !== e && x.info?.importKey === r.id))
              throw Error('Existing source ID · ' + r.id + '. Update its entry or hold the row.');
            const next = e
              ? updatedFields(
                  e,
                  r,
                  [...el('fields14' + i).querySelectorAll(':checked')].map((x) => x.value),
                )
              : normalizeEvent({
                  id: crypto.randomUUID(),
                  title: r.title,
                  location: r.location,
                  startDate: r.day,
                  endDate: r.day,
                  startTime: r.time,
                  visibility: sel.value === '-' ? 'private' : 'public',
                });
            if (e) used.add(e.id);
            Object.assign(next.info, { list14: source, importKey: r.id || next.info.importKey || '' });
            if (JSON.stringify(e) !== JSON.stringify(next)) plan.push({ e, next });
          }
          if (!plan.length) return alert('Select a change or a new entry.');
          if (!confirm('Apply ' + plan.length + ' change(s)? No rows will be deleted.')) return;
          for (const { e, next } of plan)
            if (e) {
              api.shiftLinked(e, next);
              Object.assign(e, next);
            } else doc.events.push(next);
          settings({ lastList14: source });
          save(api, 'event-revised-list');
        } catch (e) {
          alert(e.message);
        }
      });
    });
  };
  api.special14 = (it, copied) => {
    const src = copied.event;
    const options = [
      ['location', 'Venue', src.location],
      ['hours', 'Hours', [src.startTime, src.endTime].filter(Boolean).join(' – ')],
      ['short', 'Print title', src.info?.short || src.title],
      ['color', 'Color', src.color || src.info?.paint?.name],
    ];
    panel(
      'Paste details',
      `<p>${esc(src.title)} → ${esc(it.event.title)} · Entire event. The date, audience, visibility and private notes stay unchanged.${it.isUsaJamaat || it.event.league ? ' Creates a local copy.' : ''}</p>${options.map(([k, label, v]) => (v ? pick('copy14', 0, k, label + ' · ' + v) : '')).join('')}<div class="panelActions">${action('pasteFields14', 'Apply fields')}</div>`,
    );
    click('pasteFields14', () => {
      if (!api.editable()) return;
      const keys = [...document.querySelectorAll('[data-copy14]:checked')].map((n) => n.value);
      if (!keys.length) return;
      if (keys.includes('hours') && src.endTime && src.endTime <= src.startTime)
        return alert('Review the overnight hours in the editor.');
      const e = personalize(it);
      if (!e) return;
      e.info ??= {};
      if (keys.includes('hours'))
        Object.assign(e, {
          startTime: src.startTime,
          endTime: src.endTime || '',
          allDay: !src.startTime,
          timePending: false,
        });
      if (keys.includes('location')) e.location = src.location;
      if (keys.includes('short')) e.info.short = src.info?.short || src.title;
      if (keys.includes('color')) {
        e.color = src.color;
        e.info.paint = structuredClone(src.info?.paint || null);
      }
      save(api, 'event-paste-fields');
    });
  };
  api.hold14 = (it) => {
    const doc = state.doc,
      e = doc.events.find((x) => x.id === it.event.id) || it.event,
      dates = [e.startDate, ...(e.info?.holds14 || [])],
      linked = doc.events.filter((t) => t.info?.parent === e.id);
    panel(
      'Alternative dates',
      `<h3>${esc(e.title)}</h3><p>Holds are private. Confirming a date moves this event and clears its other holds.</p><div id="holds14"></div>
 <input type="date" id="holdDay14" min="${doc.month}-01"><button id="holdAdd14">Add hold</button>
 <p>Linked preparation · ${esc(linked.map((x) => x.title + ' ' + shortDate(x.startDate)).join(', ') || 'None')}</p><div class="panelActions">${action('holdSave14', 'Save private holds')}</div>`,
    );
    function draw() {
      el('holds14').innerHTML = dates
        .map((d, i) =>
          line(
            '<b>' +
              d +
              '</b> · ' +
              (i ? 'Private hold' : 'Current') +
              ' · ' +
              (state.rows[d] || []).filter((x) => x.event.id !== e.id).length +
              ' other events',
            `<button data-hold14="${i}">Confirm date</button>${i ? `<button data-remove14="${i}">Release</button>` : ''}`,
          ),
        )
        .join('');
      document.querySelectorAll('[data-remove14]').forEach(
        (b) =>
          (b.onclick = () => {
            dates.splice(+b.dataset.remove14, 1);
            draw();
          }),
      );
      document.querySelectorAll('[data-hold14]').forEach(
        (b) =>
          (b.onclick = () => {
            const d = dates[b.dataset.hold14];
            if (!api.editable() || !confirm('Confirm ' + d + ' and release the other holds?')) return;
            const next = updatedFields(e, { day: d }, ['day']);
            api.shiftLinked(e, next);
            Object.assign(e, next);
            delete e.info.holds14;
            save(api, 'event-confirm-date');
          }),
      );
    }
    click('holdAdd14', () => {
      const d = el('holdDay14').value;
      if (!validDay(d) || !d.startsWith(doc.month) || dates.includes(d))
        return alert('Choose another date in this month.');
      dates.push(d);
      draw();
    });
    click('holdSave14', () => {
      if (api.editable()) {
        (e.info ??= {}).holds14 = dates.slice(1);
        save(api, 'event-holds');
      }
    });
    draw();
  };
}
