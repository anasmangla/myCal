import { datePicker15 } from './program15.js';
import { el, esc, panel, close } from './planner.js';
import { shortDate, longDate, today, makeSchedule, shift } from '../features/schedule.js';
import { series, ordered } from '../features/planning.js';
import { showSession } from '../features/program-tools.js';

export function menuSearch(menu, it, n) {
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Find an action…';
  search.autocomplete = 'off';
  search.id = 'find15';
  search.setAttribute('aria-label', 'Search event actions');
  const box = document.createElement('div');
  box.className = 'searchMenu15';
  box.append(search);
  menu.prepend(box);
  const actions = [...menu.querySelectorAll('button')];
  const run = () => {
    const q = search.value.trim().toLowerCase(),
      move = /^mov/.test(q);
    for (const b of actions) {
      const id = b.dataset.act;
      const phrase =
        b.textContent +
        ' ' +
        ({
          style: 'color patterns',
          private: 'visibility',
          remove: 'delete remove',
          program: 'sessions',
          moveOne15: 'move date',
          moveAll15: 'move program series',
          session15: 'move session',
        }[id] || '');
      b.hidden = !(
        (!b.hasAttribute('data-find15') || !!q) &&
        !(move && (id === 'remove' || (id === 'move' && n > 1))) &&
        q.split(/\s+/).every((t) => phrase.toLowerCase().includes(t))
      );
    }
    for (const node of menu.querySelectorAll('hr,.scopeHint')) node.hidden = !!q;
    box.dataset.no = actions.some((b) => !b.hidden) ? '' : 'No matching commands';
    menu.scrollTop = 0;
  };
  search.oninput = run;
  menu.onkeydown15 && menu.removeEventListener('keydown', menu.onkeydown15, true);
  menu.onkeydown15 = (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Escape' && search.value) {
      e.preventDefault();
      e.stopImmediatePropagation();
      search.value = '';
      run();
      search.focus();
      return;
    }
    if (e.key === 'Enter' && e.target === search) {
      e.preventDefault();
      e.stopImmediatePropagation();
      actions.find((b) => !b.hidden && !b.disabled)?.click();
      return;
    }
    if (e.target !== search && e.key.length === 1 && e.key !== ' ') {
      e.preventDefault();
      e.stopImmediatePropagation();
      search.focus();
      search.value += e.key;
      run();
    }
  };
  menu.addEventListener('keydown', menu.onkeydown15, true);
  run();
}

export function selectTray(state, api, selected, list, update) {
  const root = el('tray15');
  root.hidden = !selected.size;
  root.replaceChildren();
  if (!selected.size) return;
  const visible = new Set(list.map((t) => t.seriesKey));
  const full =
    selected.size === list.length
      ? list
      : series(
          makeSchedule(
            {
              ...state.doc,
              proofLeagues: ['nhl', 'nfl'],
              settings: { ...state.doc.settings, showUsaJamaat: true },
            },
            'All',
          ),
        ).filter((t) => selected.has(t.seriesKey));
  const all = [...new Map([...list, ...full].map((it) => [it.seriesKey, it])).values()];
  for (const id of selected) if (!all.some((it) => it.seriesKey === id)) selected.delete(id);
  if (!selected.size) {
    root.hidden = true;
    return;
  }
  const hidden = all.length - list.length;
  const nodes = all.map(
    (it, i) =>
      `<button data-unpick="${i}" class="${visible.has(it.seriesKey) ? '' : 'masked15'}" title="Remove from selection">${esc(it.event.title)}${visible.has(it.seriesKey) ? '' : ' · hidden'} ×</button>`,
  );
  root.innerHTML = `<strong>${all.length} selected</strong>${nodes.join('')}${hidden ? `<button class="primary" id="choose15">Edit selection · ${hidden} hidden</button>` : ''}<button id="clear15">Clear</button>`;
  root.querySelectorAll('[data-unpick]').forEach(
    (b) =>
      (b.onclick = () => {
        selected.delete(all[+b.dataset.unpick].seriesKey);
        update();
      }),
  );
  el('clear15').onclick = () => {
    selected.clear();
    update();
  };
  if (!hidden) return;
  const choose = (fn) => {
    panel(
      'Include filtered events?',
      `<p>${hidden} selected entries are outside this view.</p>${all
        .filter((it) => !visible.has(it.seriesKey))
        .map((it) => '<p>' + esc(it.event.title) + '</p>')
        .join(
          '',
        )}<div class="panelActions"><button id="visible15" ${list.length ? '' : 'disabled'}>Visible only · ${list.length}</button><button id="all15" class="primary">Include hidden · ${all.length}</button></div>`,
    );
    el('visible15').onclick = () => {
      close();
      fn(list);
    };
    el('all15').onclick = () => {
      close();
      fn(all);
    };
  };
  el('choose15').onclick = () => choose(api.bulk);
  for (const [id, fn] of [
    ['pickEdit', api.bulk],
    ['pickGroup', api.combine],
    ['pickShift', api.shiftTimes],
    [
      'pickHide',
      (rows) => {
        if (!api.editable() || !confirm('Hide ' + rows.length + ' selected events this month?')) return;
        for (const it of rows) api.markHidden(it.isUsaJamaat ? 'usaJamaatSeries' : 'personal', it.seriesKey);
        selected.clear();
        api.save('bulk-hide');
      },
    ],
  ])
    if (el(id)) el(id).onclick = () => choose(fn);
}

function dock15() {
  const side = el('day14'),
    handle = el('divider15'),
    prefs = JSON.parse(localStorage.getItem('mycal.panel15') || '{}');
  let left = !!prefs.left,
    width = prefs.width || 0;
  const fit = () => {
    const px = Math.max(
      360,
      Math.min(Math.max(400, innerWidth - 690), width || Math.max(430, innerWidth * 0.33)),
    );
    document.body.classList.toggle('dockLeft15', left);
    document.body.style.setProperty('--daySize15', px + 'px');
    document.body.style.setProperty(
      '--dayZoom15',
      Math.min(1, Math.max(0.48, (innerWidth - px - 55) / 1100)),
    );
    handle.setAttribute('aria-valuenow', Math.round(px));
    if (el('dock15')) el('dock15').textContent = left ? 'Dock right' : 'Dock left';
  };
  const save = () => {
    fit();
    localStorage.setItem('mycal.panel15', JSON.stringify({ width, left }));
  };
  handle.onpointerdown = (e) => {
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = (m) => {
      width = left ? m.clientX : innerWidth - m.clientX;
      fit();
    };
    handle.onpointerup = handle.onpointercancel = () => {
      handle.onpointermove = null;
      save();
    };
  };
  handle.ondblclick = () => {
    width = 0;
    save();
  };
  handle.onkeydown = (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) {
      e.preventDefault();
      width = e.key === 'Home' ? 0 : side.offsetWidth + (left ? 1 : -1) * (e.key === 'ArrowRight' ? 25 : -25);
      save();
    }
  };
  side.addEventListener('click', (e) => {
    if (e.target.closest('#dock15')) {
      left = !left;
      save();
    }
  });
  window.addEventListener('resize', fit);
  fit();
  return fit;
}
export function bindDesk15(state, api) {
  const fit = dock15(),
    grid = el('calendarBody'),
    trail = [];
  datePicker15(state, api);
  let cursor = -1,
    jumping = false,
    guide = '',
    month = '';
  const status = () => {
    for (const [i, d] of [
      ['back15', -1],
      ['nextPlace15', 1],
    ]) {
      const p = trail[cursor + d],
        b = el(i);
      b.disabled = !p;
      b.title = (d < 0 ? 'Back' : 'Forward') + (p ? ' · ' + p.label : '');
    }
  };
  const capture = () => {
    const prev = trail[cursor];
    if (prev && !prev.proof) {
      prev.x = scrollX;
      prev.y = scrollY;
      prev.scroll = el('table14').scrollTop;
      prev.side = el('day14').scrollTop;
    }
  };
  api.visit15 = (label, loc = {}) => {
    if (jumping || !state.doc) return;
    const place = {
      label,
      month: state.doc.month,
      filter: state.filter,
      ...api.location15(),
      ...loc,
      x: scrollX,
      y: scrollY,
      scroll: el('table14').scrollTop,
      side: el('day14').scrollTop,
    };
    const old = trail[cursor];
    if (
      old &&
      old.label === label &&
      old.month === place.month &&
      old.filter === place.filter &&
      old.row === place.row &&
      !!old.proof === !!place.proof
    )
      trail[cursor] = place;
    else {
      trail.splice(cursor + 1);
      trail.push(place);
      if (trail.length > 32) trail.shift();
      cursor = trail.length - 1;
    }
    status();
  };
  api.rememberProof15 = (opts, pos) =>
    api.visit15('Proof · ' + opts.filter, { proof: structuredClone(opts), pos });
  async function jump(d) {
    const p = trail[cursor + d];
    if (!p || jumping) return;
    capture();
    jumping = true;
    try {
      if (el('plannerDialog').open) close();
      if (state.doc.month !== p.month) await api.go(p.month);
      if (state.doc.month !== p.month) return;
      cursor += d;
      const filter = el('audienceFilter');
      if (p.filter !== state.filter) {
        filter.value = p.filter;
        filter.dispatchEvent(new Event('change'));
      }
      api.restoreLocation15(p);
      if (p.proof) api.exportDesk(structuredClone(p.proof), p.pos);
      else {
        el('table14').scrollTop = p.scroll;
        el('day14').scrollTop = p.side;
        scrollTo(p.x, p.y);
        const target = [...grid.querySelectorAll('[data-key]')].find((n) => n.dataset.key === p.row);
        target?.focus({ preventScroll: true });
      }
    } finally {
      jumping = false;
      status();
    }
  }
  el('back15').onclick = () => jump(-1);
  el('nextPlace15').onclick = () => jump(1);
  api.jump15 = jump;
  api.trail15 = () => [cursor > 0, cursor < trail.length - 1];
  api.guide15 = (day) => {
    guide = day || '';
    fit();
    const cells = [...grid.querySelectorAll('.day-cell')],
      idx = cells.findIndex((n) => n.dataset.date === day);
    cells.forEach((c, i) => {
      c.classList.toggle('rowGuide15', idx >= 0 && Math.floor(i / 7) === Math.floor(idx / 7));
      c.classList.toggle('colGuide15', idx >= 0 && i % 7 === idx % 7);
      c.classList.toggle('cross15', idx === i);
      c.dataset.week15 = i % 7 ? '' : 'W' + (1 + Math.floor(i / 7));
    });
    [...el('weekdayHeader').children].forEach((n, i) =>
      n.classList.toggle('heading15', idx >= 0 && i === idx % 7),
    );
    el('trace15').textContent = idx < 0 ? '' : 'Week ' + (1 + Math.floor(idx / 7)) + ' · ' + longDate(day);
  };
  for (const id of ['day14', 'table14'])
    el(id).addEventListener('scroll', () => {
      if (!jumping && trail[cursor] && !trail[cursor].proof) capture();
    });
  window.addEventListener(
    'scroll',
    () => {
      if (!jumping && trail[cursor] && !trail[cursor].proof) capture();
    },
    { passive: true },
  );
  const before = api.startDrawer;
  api.startDrawer = (source, date, payload) => {
    before(source, date, payload);
    api.guide15(date);
    api.visit15(source.title || longDate(date), {
      day: date,
      row: state.rows[date]?.find((x) => x.event.id === source.id)?.occurrenceKey || '',
      dock: true,
    });
  };
  const dayFocus = (e) => {
    const n = e.target.closest('.day-cell[data-in-month="true"]');
    if (n && n.dataset.date !== guide) api.guide15(n.dataset.date);
  };
  grid.addEventListener('focusin', dayFocus);
  grid.addEventListener('pointerdown', dayFocus, true);
  const counts = (e) => {
    const b = e.target.closest('.count15');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const day = b.closest('.day-cell').dataset.date,
      items = (state.rows[day] || []).flatMap((it) =>
        it.sessions?.length > 1
          ? [it, ...it.sessions.map((s) => ({ ...it, session: s, piece15: true, sessionId: s.ordinal }))]
          : [it],
      );
    const pop = el('stack15');
    pop.innerHTML =
      `<div class="line14"><b>${longDate(day)}</b><button aria-label="Close entries">×</button></div>` +
      items
        .map(
          (it, i) =>
            `<button data-stack15="${i}"><b>${esc(it.piece15 ? '↳ ' + (it.session.activity || 'Session ' + (it.sessionId + 1)) : it.event.title)}</b><small>${esc(it.piece15 ? it.session.detail : it.sessions?.length > 1 ? 'Program · ' + it.sessions.length + ' sessions' : it.sessions?.[0]?.detail || it.when)}</small></button>`,
        )
        .join('');
    pop.hidden = false;
    const r = b.getBoundingClientRect();
    pop.style.left = Math.max(6, Math.min(innerWidth - pop.offsetWidth - 12, r.left)) + 'px';
    pop.style.top = Math.max(6, Math.min(r.bottom, innerHeight - pop.offsetHeight - 12)) + 'px';
    const clear = () => grid.querySelectorAll('.hover15').forEach((n) => n.classList.remove('hover15'));
    const done = () => {
      clear();
      pop.hidden = true;
    };
    pop.querySelector('button').onclick = done;
    pop.querySelectorAll('[data-stack15]').forEach((node) => {
      const it = items[+node.dataset.stack15];
      node.onmouseenter = node.onfocus = () => {
        clear();
        grid
          .querySelectorAll('[data-key]')
          .forEach((x) =>
            x.classList.toggle(
              'hover15',
              x.dataset.key === it.occurrenceKey ||
                (x.dataset.series === it.seriesKey && x.dataset.from <= day && x.dataset.to >= day),
            ),
          );
      };
      node.onmouseleave = clear;
      node.onclick = node.oncontextmenu = (ev) => {
        ev.preventDefault();
        done();
        if (it.piece15 && ev.type !== 'contextmenu' && !state.doc.settings.approved) {
          api.programDialog(it);
          el('programQuick')?.querySelector('.openGrid13')?.click();
          document
            .querySelector(
              '.matrix13 [data-i="' +
                Math.round((Date.parse(day) - Date.parse(it.event.startDate)) / 86400000) +
                '"][data-j="' +
                it.sessionId +
                '"] [data-field=start]',
            )
            ?.focus();
          return;
        }
        api.eventMenu(it, ev.clientX || r.left, ev.clientY || r.top);
      };
    });
    pop.onkeydown = (ev) => {
      if (ev.key === 'Escape') done();
    };
    pop.querySelector('button').focus();
    const away = (ev) => {
      if (!pop.contains(ev.target)) {
        done();
        document.removeEventListener('pointerdown', away, true);
      }
    };
    document.addEventListener('pointerdown', away, true);
  };
  grid.addEventListener('click', counts, true);
  api.refresh15 = () => {
    if (!state.doc) return;
    if (month !== state.doc.month) {
      month = state.doc.month;
      guide = '';
      api.visit15(month, { day: month + '-01', dock: false, table: false, row: '' });
    }
    api.guide15(guide);
    api.dateRefresh15?.();
    api.followCount15?.();
    status();
  };
}
