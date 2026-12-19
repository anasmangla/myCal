import {styleKey} from '../features/style15.js';
import { showSession } from '../features/program-tools.js';
import { drawStrips } from './observance.js';
import { nearby } from './edges.js';
import { swatch, styleOf } from './swatch.js';
import { themes, packWeek, offsetOf } from '../features/program.js';
import { labelFor, shortDate, localBreak } from '../features/schedule.js';
import { enableEventDrag } from './drag.js';

function colors(node, it) {
  if(!it.paint&&['chevrons','waves','crosshatch','diamonds','circles','squares'].includes(it.program.pattern)&&node.classList.contains('programBand')){
 swatch(node,styleOf(it));return}
  if (it.paint) {
    swatch(node, it.paint, !node.classList.contains('programBand'));
    return;
  }
  const t = themes.find((t) => t[0] === it.program.theme) || themes[0];
  node.style.setProperty('--programColor', t[2]);
  node.style.setProperty('--programTint', t[3]);
  node.classList.add('motif-' + it.program.pattern);
}
const tag = (name, cls, text = '') => {
  const n = document.createElement(name);
  n.className = cls;
  n.textContent = text;
  return n;
};
function rangeText(a, b) {
  return shortDate(a) + '–' + (a.slice(0, 7) === b.slice(0, 7) ? Number(b.slice(-2)) : shortDate(b));
}
export function hasSession(it) {
  return showSession(it);
}
export function dailyChip(node, it) {
  const s = it.session;
  colors(node, it);
  node.classList.add('programDay');
  node.dataset.key = it.occurrenceKey;
  if (it.marker && !(it.sessions?.length > 1)) node.append(it.marker + ' ');
  node.title = [it.event.title, it.when, s.activity, s.location].filter(Boolean).join('\n');
  if(it.groupTimes15)node.classList.add("times15");
  if (it.printDetail != null && !s.dayOff && !it.cancelled) {
    node.append(tag('span', 'sessionPiece', it.printDetail));
    return;
  }
  if (it.sessions?.length > 1 && !s.dayOff) {
    for (const x of it.sessions)
      node.append(
        tag(
          'span',
          'sessionPiece',
          [
            x.private || it.event.visibility === 'private' ? 'Private' : '',
            x.cancelled ? 'Cancelled' : '',
            x.marker,
            x.detail,
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      );
    node.title = it.detail;
    return;
  }
  if (s.private || it.event.visibility === 'private') node.append(tag('b', 'flag', 'Private '));
  if (s.dayOff || s.cancelled) node.append(tag('b', 'dayOff', 'Cancelled · ' + (it.short || it.event.title)+(s.reference16?' · '+s.activity:'')));
  else {
    if (s.startTime||it.event.info?.timeWait16) node.append(tag('strong', 'sessionTime', it.when));
    if (s.activity) node.append(tag('span', 'activity', s.activity));
    if (s.location) node.append(tag('span', 'sessionVenue', s.location));
    if (!s.startTime && !s.activity && !s.location) node.append(tag('span', '', it.when));
  }
  node.setAttribute('aria-label', it.event.title + ' · ' + node.textContent);
}
function drawKey(body, rows, open, context) {
  body.parentElement.querySelector('.programKey')?.remove();
  const entries = new Map();
  for (const d of Object.keys(rows).sort())
    for (const it of rows[d]) {
      if (!it.keyNumber) continue;
      if (!entries.has(it.keyNumber)) entries.set(it.keyNumber, []);
      entries.get(it.keyNumber).push(it);
    }
  const paints = new Map();
  for (const x of Object.values(rows).flat())
    if (x.paint?.name) paints.set(x.legend15?styleKey(x.paint):JSON.stringify(x.paint),x.legend15?{...x.paint,name:x.legend15}:x.paint);
    else if (x.program && x.event.info?.program?.styled) {
      const p = styleOf(x);
      paints.set(x.legend15?styleKey(p):JSON.stringify(p),x.legend15?{...p,name:x.legend15}:p);
    }
  const symbols = new Map();
  for (const it of Object.values(rows).flat())
    for (const x of [it, ...(it.sessions || [])])
      if (x.marker && x.location) symbols.set(x.location, x.marker);
  const milestones=Object.values(rows).flat().filter(x=>x.milestone15&&(x.milestone15.length>8||x.program?.strip));
  const meanings=new Map();
  for(const x of Object.values(rows).flat())for(const k of [x.paint?.pattern||x.program?.pattern,x.accent16?.pattern]){
    const meaning=x.meanings16?.[k];if(meaning&&k&&k!=='solid')meanings.set(k,meaning)
  }
  if (!meanings.size&&!milestones.length&&!entries.size && !paints.size && !symbols.size) return;
  const key = tag('div', 'programKey');
  if(meanings.size){
    const samples=tag('div','styleLegend');
    for(const [k,v] of meanings){
      const chip=tag('span','',k+' · '+v);swatch(chip,{color:'#213e51',pattern:k,place:'left',strength:60,clearance:20});samples.append(chip)
    }key.append(samples)
  }
  if(milestones.length)key.append(tag('div','venueLegend',milestones.map(x=>'▴ '+shortDate(x.occurrenceDate)+' · '+x.event.title+' · '+x.milestone15).join('   /   ')));
  if (symbols.size)
    key.append(tag('div', 'venueLegend', [...symbols].map(([v, m]) => m + ' ' + v).join('   ·   ')));
  if (paints.size) {
    const legend = tag('div', 'styleLegend');
    for (const p of paints.values()) {
      const node = tag('span', '', [p.name,p.coHost].filter(Boolean).join(' + '));
      swatch(node, p);node.dataset.match16=styleKey(p);
      legend.append(node);
    }
    key.append(legend);
  }
  for (const [num, items] of entries) {
    const first = items[0],
      e = first.event,
      row = tag('div', 'keyRow');
    colors(row, first);
    row.dataset.ref = num;
    const title = tag('button', 'keyTitle', (e.info?.cancelled ? 'Cancelled · ' : '') + e.title);
    if (first.usual) title.append(' · ' + first.usual + ' unless noted');
    title.prepend(tag('b', 'keyNumber', num));
    const bind = (n, it) => {
      n.type = 'button';
      n.dataset.key = it.occurrenceKey;
      n.dataset.from = it.occurrenceDate;
      n.onclick = () => open?.(it);
      n.oncontextmenu = (ev) => {
        ev.preventDefault();
        context?.(it, ev.clientX, ev.clientY);
      };
    };
    bind(title, first);
    row.append(title);
    const groups = [];
    for (const it of items) {
      if (it.session.hidden) continue;
      const value = [
        it.marker,
        it.session.private ? 'Private' : '',
        it.cancelled
          ? 'Cancelled'
          : (it.printDetail ?? it.detail) || (it.usual ? 'Regular schedule' : it.when),
      ]
        .filter(Boolean)
        .join(' · ');
      const prev = groups.at(-1);
      if (prev && prev.value === value && offsetOf(prev.end, it.occurrenceDate) === 1)
        prev.end = it.occurrenceDate;
      else groups.push({ it, end: it.occurrenceDate, value });
    }
    for (const { it, end, value } of groups) {
      const part = tag('button', 'keyItem' + (it.cancelled ? ' dayOff' : ''), value);
      part.prepend(
        tag('b', '', (end === it.occurrenceDate ? shortDate(end) : rangeText(it.occurrenceDate, end)) + '  '),
      );
      bind(part, it);
      part.dataset.to = end;
      row.append(part);
    }
    key.append(row);
  }
  body.after(key);
}
function handle(button, it, side) {
  const grip = tag('span', 'rangeGrip no-print ' + side);
  grip.dataset.handle = side;
  grip.title = 'Drag to change the ' + side + ' date';
  grip.setAttribute('aria-hidden', 'true');
  button.append(grip);
  grip.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  grip.onpointerdown = (e) => {
    if (e.button !== 0 || document.body.classList.contains('draggingEvent')) return;
    e.preventDefault();
    e.stopPropagation();
    const sheet = button.closest('.calendar-sheet'),
      hint = document.getElementById('dragHint');
    const cells = [...sheet.querySelectorAll('.day-cell[data-in-month="true"]')];
    const event = it.event;
    let date;
    const adjacent = nearby(cells, side);
    const move = (ev) => {
      const cell =
        adjacent.get(ev.clientX, ev.clientY) ||
        document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => cells.includes(n));
      date = cell?.dataset.date;
      const a = side === 'start' ? date : event.startDate,
        b = side === 'end' ? date : event.endDate;
      if (a > b) date = null;
      for (const n of cells)
        n.classList.toggle('resizePreview', !!date && n.dataset.date >= a && n.dataset.date <= b);
      hint.hidden = false;
      hint.textContent = date
        ? rangeText(a, b) + ' · ' + (offsetOf(a, b) + 1) + ' day(s)'
        : 'Choose a date in order · move to an edge for the next week';
      hint.style.left = Math.max(8, Math.min(innerWidth - 325, ev.clientX + 14)) + 'px';
      hint.style.top = Math.max(8, ev.clientY - 50) + 'px';
    };
    const stop = () => {
      adjacent.stop();
      sheet.classList.remove('resizingProgram');
      cells.forEach((n) => n.classList.remove('resizePreview'));
      button.draggable = true;
      hint.hidden = true;
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointercancel', stop, true);
      window.removeEventListener('blur', stop);
    };
    const key = (ev) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        stop();
      }
    };
    const finish = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      move(ev);
      stop();
      if (date) document.dispatchEvent(new CustomEvent('programresize', { detail: { it, date, side } }));
    };
    sheet.classList.add('resizingProgram');
    button.draggable = false;
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', stop, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', stop);
  };
}
export function drawBands(body, weekDates, rows, open, context, drop, decorate, editable) {
  const runs = [];
  const printed = new Set();
  drawStrips(body, rows, open, context, colors, decorate, weekDates);
  for (const [i, days] of weekDates.entries()) {
    for (let j = 0; j < 7; j++) body.children[i * 7 + j].style.gridArea = `${i + 1} / ${j + 1}`;
    const list = [];
    for (const [col, day] of days.entries())
      for (const item of rows[day] || []) {
        if (!item.program || item.program.strip) continue;
        const same = (n) => rows[days[n]]?.find((it) => it.seriesKey === item.seriesKey && it.phase16?.name===item.phase16?.name);
        if (!item.program.separate15&&same(col - 1)) continue;
        let last = col;
        while (!item.program.separate15&&last < 6 && same(last + 1)) last++;
        let ranked=item;
        for(let pos=col;pos<=last;pos++){
          const candidate=same(pos);
          if(candidate?.rank<0){ranked={...item,rank:candidate.rank};break}
        }
        list.push({i,col,last,item:ranked,same,days,desired:item.program.lane15&&!item.program.free15.includes(days[0])?item.program.lane15-1:null});
      }
    runs.push(...packWeek(list));
  }
  const headings = new Set();
  for (const { i, col, last, item, same, days, lane,desired } of runs) {
    const btn = tag('button', 'weekband programBand');
    btn.type = 'button';
    btn.style.gridArea = `${i + 1} / ${col + 1} / ${i + 2} / ${last + 2}`;
    btn.style.setProperty('--lane', lane);
    const start = localBreak(item.event) ? '2027-02-08' : item.event.startDate;
    const end = localBreak(item.event) ? '2027-03-09' : item.event.endDate;
    const breaks = item.event.info?.program?.days;
    const left = start < days[col] && !breaks?.[offsetOf(start, days[col]) - 1]?.gap,
      right = end > days[last] && !breaks?.[offsetOf(start, days[last]) + 1]?.gap,
      name =
        (item.parallel && !headings.has(i + '|' + item.parallel) ? item.parallel + ' / ' : '') +
        (item.required15?.includes('title')?item.event.title:item.compact
          ? ''
          : (printed.has(item.seriesKey) && item.program.continuation) ||
            (item.program.continuation ? labelFor(item.event) : item.short || labelFor(item.event)));
    const firstSeen = !printed.has(item.seriesKey);
    printed.add(item.seriesKey);
    if (item.parallel) headings.add(i + '|' + item.parallel);
    const where = rangeText(start, end);
    const busy = col === last && rows[days[col]].filter((it) => it.program).length >= 3;
    const dates =
      localBreak(item.event) || (busy&&!item.program.separate15) || (item.program.numbering === 'none' && col === last)
        ? ''
        : item.program.numbering === 'active' && (item.activeTotal <= 0||item.dayNumber<1)
          ? ''
          : col === last
            ? (item.program.separate15?' · Session ':' · Day ') + item.dayNumber + ' of ' + item.activeTotal
            : item.program.numbering === 'active'
              ? ' · Days ' +
                item.dayNumber +
                '–' +
                (rows[days[last]]?.find((x) => x.seriesKey === item.seriesKey)?.dayNumber || item.dayNumber) +
                ' of ' +
                item.activeTotal
              : ' · ' + where;
    const number = item.keyNumber ? '#' + item.keyNumber + '  ' : '';
    const fromBreak = !item.program.separate15&&start < days[col] && !left,
      toBreak = !item.program.separate15&&end > days[last] && !right;
    const usual = firstSeen && item.usual && !item.keyNumber ? ' · ' + item.usual + ' unless noted' : '';
    const bar =
      (left ? '← ' : fromBreak ? '┃ ' : '') +
      name + (item.phase16?' · '+item.phase16.name:'') +
      days.slice(col,last+1).flatMap((day,j)=>(same(col+j)?.windows16||[]).map(w=>' · '+(last===col?'':shortDate(day)+' ')+w.name+' '+w.when)).join('') +
      (item.compact ? '' : dates) +
      usual +
      (right ? ' →' : toBreak ? ' ┃' : '');
    if (fromBreak) btn.classList.add('afterBreak');
    if (toBreak) btn.classList.add('beforeBreak');
    decorate(btn, { ...item, session: null, cancelled: !!item.event.info?.cancelled }, bar);
    btn.style.removeProperty('background-color');
    colors(btn, item);
    if(item.phase16){
      swatch(btn,{...styleOf(item),color:item.phase16.color,treatment:'solid'});
      btn.style.setProperty('border-bottom','3px solid '+item.phase16.base,'important')
    }
    for(let pos=col;pos<=last;pos++){
      const mark=same(pos)?.accent16;if(!mark)continue;
      const tick=tag('span','tick16',mark.label);
      swatch(tick,{color:'#163e55',pattern:mark.pattern,strength:52,size:10,place:'top'});
      tick.style.left=((pos-col)*100/(last-col+1))+'%';tick.style.width=100/(last-col+1)+'%';
      btn.style.setProperty('padding-top','22px','important');btn.append(tick)
    }
    let phase=offsetOf(item.event.startDate,days[col]);
    const sessions=item.event.info?.program?.days||{};
    for(let i=phase-1;i>=0;i--)if(sessions[i]?.gap){phase-=i+1;break}
    btn.dataset.phase14=Math.max(0,phase);
    btn.dataset.series = item.seriesKey;
    if (item.keyNumber) {
      btn.dataset.ref = item.keyNumber;
      btn.prepend(tag('b', 'jumpRef', number.trim() + ' '));
    }
    if (!item.paint&&!btn.dataset.motif) btn.prepend(tag('u', ''));
    btn.title =
      'Drag either end to resize · Right-click for layout and days\n' + where + ' · ' + item.event.title;
    btn.setAttribute(
      'aria-label',
      item.event.title + ' · ' + where + ' · ' + (offsetOf(start, end) + 1) + ' days',
    );
    btn.classList.toggle('continuesLeft', left);
    btn.classList.toggle('continuesRight', right);
    Object.assign(btn.dataset, {
      from: days[col],
      to: days[last],
      layout: item.program.layout,
      lane,
      row: i,
      col,
      last,
    });
    const atPoint = (ev) => {
      if (!ev.clientX) return item;
      const n = days.findIndex((_, j) => {
        const r = body.children[7 * i + j].getBoundingClientRect();
        return ev.clientX >= r.left && ev.clientX < r.right;
      });
      return same(Math.max(col, Math.min(last, n))) || item;
    };
    enableEventDrag(btn, atPoint, drop);
    btn.onclick = (ev) => open?.(atPoint(ev));
    btn.oncontextmenu = (ev) => {
      ev.preventDefault();
      context?.(atPoint(ev), ev.clientX, ev.clientY);
    };
    if (drop && editable) {
      if (!left && !fromBreak) handle(btn, item, 'start');
      if (!right && !toBreak) handle(btn, same(last), 'end');
    }
    if(desired!=null)btn.dataset.laneLock15='1';
    for(let pos=col;pos<=last;pos++){
     const label=same(pos)?.milestone15;if(!label)continue;
     btn.classList.add('marks15');
     const tick=tag('span','tick15','▴ '+(label.length>8?shortDate(days[pos]):label));
     tick.style.left=((pos-col)*100/(last-col+1))+'%';tick.style.width=(100/(last-col+1))+'%';
     btn.append(tick)
    }
    body.append(btn);
  }
  drawKey(body, rows, open, context);
  if (open)
    for (const n of body.parentElement.querySelectorAll('.jumpRef,.keyNumber')) {
      const from = n.closest('[data-ref]'),
        all = [...body.parentElement.querySelectorAll('[data-ref="' + from.dataset.ref + '"]')];
      const mark = (v) => all.forEach((x) => x.classList.toggle('referenceHover', v));
      n.onpointerenter = () => mark(true);
      n.onpointerleave = () => mark(false);
      n.onpointerdown = (e) => e.stopPropagation();
      n.onclick = (e) => {
        e.stopPropagation();
        e.preventDefault();
        const dest = all.find((x) => x.classList.contains('keyRow') !== from.classList.contains('keyRow'));
        dest?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        mark(true);
        setTimeout(() => mark(false), 1800);
      };
    }
}
// Measure wrapped labels after column widths settle. Only occupied columns reserve that height.
export function fitBands(grid, manual = false) {
  const bands = [...grid.querySelectorAll('.programBand')];
  const sheet = grid.parentElement;
  const editing = sheet.id === 'calendarSheet' && !sheet.classList.contains('sizing');
  if (editing && !manual) sheet.style.removeProperty('--programHeight');
  if (!bands.length || !grid.clientWidth) return;
  const cells = [...grid.querySelectorAll('.day-cell')],
    slots = cells.map(() => 0);
  const measured = bands
    .map((b) => ({ b, height: b.offsetHeight }))
    .sort((a, b) => a.b.dataset.lane - b.b.dataset.lane);
  for (const { b, height } of measured) {
    const { row, col, last } = b.dataset,
      first = 7 * row + Number(col),
      end = 7 * row + Number(last) + 1;
    const offset=-Math.round((Number(b.dataset.phase14)||0)*grid.clientWidth/7);
    for(const tile of [b,...b.querySelectorAll('u,.motifTab')])tile.style.backgroundPositionX=offset+'px';
    const y = Math.max(...slots.slice(first, end),b.dataset.laneLock15?+b.dataset.lane*27:0);
    b.style.setProperty('--barY', y + 'px');
    slots.fill(y + height + 3, first, end);
  }
  for (const [i, c] of cells.entries()) c.style.setProperty('--barGap', slots[i] + 'px');
  if (manual || grid.classList.contains('focusWeek')) return;
  const needs = Array(cells.length / 7).fill(0);
  let height = grid.clientHeight;
  for (const [i, c] of cells.entries()) {
    const row = Math.floor(i / 7);
    if (c.dataset.inMonth !== 'true') continue;
    const head = c.querySelector('.calendar-cell-header');
    let h = head.offsetHeight + slots[i] + 12;
    for (const n of c.children) {
      if (
        n === head ||
        n.matches('.no-print') ||
        !n.offsetHeight ||
        getComputedStyle(n).position === 'absolute'
      )
        continue;
      const style = getComputedStyle(n);
      h +=
        Math.max(n.offsetHeight, n.scrollHeight) +
        parseFloat(style.marginTop) +
        parseFloat(style.marginBottom);
    }
    needs[row] = Math.max(needs[row], h);
  }
  const total = needs.reduce((s, n) => s + n, 0);
  if (!height) return;
  if (total > height && editing) {
    const extra = total - height + 6;
    sheet.style.setProperty('--programHeight', sheet.offsetHeight + extra + 'px');
    height = grid.clientHeight;
  }
  if (total > height) {
    grid.style.gridTemplateRows = needs.map((n) => 'minmax(0,' + n + 'fr)').join(' ');
    return;
  }
  // Water-fill the quiet weeks to equal heights while preserving busy weeks.
  let left = height;
  const sizes = needs.slice();
  const sorted = needs.map((n, i) => ({ n, i })).sort((a, b) => b.n - a.n);
  for (const [k, { n, i }] of sorted.entries()) {
    sizes[i] = Math.max(n, left / (needs.length - k));
    left -= sizes[i];
  }
  grid.style.gridTemplateRows = sizes.map((n) => 'minmax(0,' + n + 'fr)').join(' ');
}
