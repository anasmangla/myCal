import { blocks, delayDay, minutes, rotateWeeks, wall } from '../features/timeline14.js';
import { sessionIssue, splitRows, joinRows } from '../features/program-tools.js';
import { esc } from './planner.js';
import { shortDate, clock } from '../features/schedule.js';

export function timelineTools(q, show, rows, e, date, n, commit) {
  const label = (d, t) => clock({ startTime: t }, date(d));
  const warn = (msg) => (q('#warn13').textContent = msg);
  q('#rotate14').onclick = () => {
    show(`<b>Alternate seven-day weeks from ${date(0)}</b> · Existing exceptions and breaks stay in place.
 ${['A', 'B'].map((k) => `<div class="tools14"><b>Week ${k}</b><input id="what${k}" placeholder="Activity"><input id="start${k}" type="time"><input id="end${k}" type="time"><input id="where${k}" placeholder="Venue"></div>`).join('')}
 <div class="tools14">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((x, i) => `<label><input class="rotate14" type="checkbox" value="${i}" checked> ${x}</label>`).join('')}<label><input type="checkbox" id="pause14" checked> Pause on full weeks off</label><button id="seeRotation">Preview dates</button></div><div id="rotation14"></div>`);
    q('#tools13').oninput = () => q('#rotation14')?.replaceChildren();
    q('#seeRotation').onclick = () => {
      const spec = ['A', 'B'].map((k) => ({
        start: q('#start' + k).value,
        end: q('#end' + k).value,
        venue: q('#where' + k).value.trim(),
        activity: q('#what' + k).value.trim(),
      }));
      if (spec.some((s) => !s.activity || sessionIssue(s, e.startTime)))
        return warn('Enter both activities and check their hours.');
      const week = [...q('#tools13').querySelectorAll('.rotate14:checked')].map((x) => +x.value);
      const { next, changes } = rotateWeeks(
        rows(),
        n,
        ...spec,
        q('#pause14').checked,
        week,
        new Date(date(0)).getUTCDay(),
      );
      warn('');
      q('#rotation14').innerHTML =
        `<div class="previewLines">${changes.map((x) => shortDate(date(x.day)) + ' · ' + x.pattern).join(' / ') || 'No blank dates to fill.'}</div><button id="runRotate" ${changes.length ? '' : 'disabled'}>Apply to ${changes.length} dates</button>`;
      q('#runRotate').onclick = () => commit(next);
    };
  };
  q('#timeline14').onclick = () => {
    let selected;
    const lists = Array.from({ length: n }, (_, i) => blocks(rows()[i], e));
    let first = 1440,
      last = 0;
    for (const list of lists)
      for (const x of list) {
        first = Math.min(first, x.a);
        last = Math.max(last, x.b);
      }
    if (!last) {
      warn('Set a start time on a session to display it here.');
      return;
    }
    first = Math.max(0, Math.floor(first / 60) * 60 - 60);
    last = Math.min(2880, Math.ceil(last / 60) * 60 + 60);
    const unit = 100 / (last - first);
    show(`<div class="tools14"><b>Buffalo time · Drag a session in 15-minute steps or select it to edit.</b><small>Ctrl-click several sessions on one date, then use Move / copy block. Unspecified duration uses a 30-minute preview. Pin fixed times in the table.</small></div>
 <div class="tracks14"><div style="min-width:${Math.max(1010, ((last - first) / 60) * 85)}px"><div class="track14 axis14"><b>Date</b><div>${Array.from({ length: (last - first) / 60 }, (_, i) => `<span>${first + i * 60 >= 1440 ? '+1 ' : ''}${label(0, wall(first + i * 60)).replace(/:00| E[SD]T/g, '')}</span>`).join('')}</div></div>
 ${lists
   .map((list, i) => {
     const levels = [];
     const tiles = list.map((t) => {
       let level = levels.findIndex((b) => b <= t.a);
       if (level < 0) level = levels.length;
       levels[level] = Math.max(t.b, t.a + 55);
       const title = [
         t.s.track,
         t.name,
         label(i, wall(t.a)),
         t.s.fixed ? 'Fixed' : '',
         t.cancelled ? 'Cancelled' : '',
       ]
         .filter(Boolean)
         .join(' · ');
       return `<button class="timeBlock14 ${t.s.fixed ? 'pinTime14' : ''}" title="${esc(title)}" data-x="${t.i}" data-y="${i}" style="top:${level * 35 + 2}px;left:${(t.a - first) * unit}%;width:${(t.b - t.a) * unit}%" ${t.cancelled || t.s.fixed ? 'disabled' : ''}>${esc((t.s.fixed ? '⚑ ' : '') + (t.s.track ? t.s.track + ' · ' : '') + t.name)}</button>`;
     });
     return `<div class="track14"><b>${shortDate(date(i))}</b><div class="rail14" style="height:${Math.max(1, levels.length) * 35 + 4}px;background-size:${unit * 60}% 100%">${tiles.join('') || (rows()[i]?.gap ? 'Break' : 'No timed sessions')}</div></div>`;
   })
   .join('')}</div></div>
 <div class="tools14"><strong id="which14">Choose a block</strong><input type="time" id="when14"><label><input id="later14" type="checkbox" checked> Shift following sessions until next fixed time</label><button id="doShift14" disabled>Apply to table</button></div><div id="changes14"></div>`);
    function preview() {
      const action = q('#doShift14');
      action.disabled = true;
      if (!selected) return;
      const { i, j } = selected;
      try {
        const { changes, gap, warnings, updated, pinned } = delayDay(
          rows()[i],
          e,
          j,
          q('#when14').value,
          q('#later14').checked,
        );
        q('#changes14').textContent =
          changes.map((c) => c.title + ' · ' + label(i, c.before) + ' → ' + label(i, c.after)).join(' / ') +
          (pinned ? ' · ' + gap + ' min before ' + pinned.name : '');
        warn(warnings.join(' / '));
        action.disabled = !!warnings.length;
        action.onclick = () => commit({ ...rows(), [i]: updated });
      } catch (err) {
        warn(err.message);
      }
    }
    q('#when14').oninput = q('#later14').onchange = preview;
    for (const b of q('.tracks14').querySelectorAll('button')) {
      const i = +b.dataset.y,
        j = +b.dataset.x,
        t = lists[i].find((x) => x.i === j);
      const select = () => {
        selected = { i, j };
        q('#which14').textContent = shortDate(date(i)) + ' · ' + t.name;
        q('#when14').value = wall(t.a);
        preview();
      };
      b.onclick = (ev) => {
        if (!ev.detail) select();
      };
      b.onpointerdown = (ev) => {
        if(ev.ctrlKey||ev.metaKey){
         if(t.s.fixed||t.cancelled)return;
         for(const n of q('.tracks14').querySelectorAll('.selectedBlock15'))if(n.dataset.y!==b.dataset.y)n.classList.remove('selectedBlock15');
         b.classList.toggle('selectedBlock15');ev.preventDefault();return
        }
        select();
        b.setPointerCapture(ev.pointerId);
        const x = ev.clientX,
          w = b.parentElement.clientWidth;
        b.onpointermove = (m) => {
          const delta = Math.round((((m.clientX - x) / w) * (last - first)) / 15) * 15;
          const v = Math.max(0, Math.min(1439, t.a + delta));
          q('#when14').value = wall(v);
          b.style.transform = 'translateX(' + ((v - t.a) * w) / (last - first) + 'px)';
          preview();
        };
        b.onpointerup = b.onpointercancel = () => {
          b.onpointermove = null;
          b.style.transform = '';
        };
      };
    }
  };
}
