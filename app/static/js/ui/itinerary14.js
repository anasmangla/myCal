import { el, esc, panel, close } from './planner.js';
import { downloadBlob } from './community.js';
import { shift, makeSchedule } from '../features/schedule.js';
import { offsetOf } from '../features/program.js';
import { currentMonths } from '../storage/indexeddb.js';
const label = (d) =>
  new Date(d + 'T12:00Z').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
  });
async function pdf(pages, file) {
  const [{ default: render }, { PDFDocument }] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm'),
    import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm'),
  ]);
  const doc = await PDFDocument.create();
  await document.fonts.ready;
  for (const page of pages) {
    const canvas = await render(page, { scale: 2, backgroundColor: '#fff', logging: false }),
      img = await doc.embedPng(canvas.toDataURL());
    const sheet = doc.addPage([612, 792]);
    sheet.drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
  }
  downloadBlob(new Blob([await doc.save()], { type: 'application/pdf' }), file + '.pdf');
}
export function bindItineraries(state, api) {
  api.split14 = (it) => {
    if (!api.editable()) return;
    const { event: src } = it,
      first = shift(src.startDate, 1);
    panel(
      'Split program',
      `<h3>${esc(src.title)}</h3><label>First day of the second program <input id="splitDay14" type="date" min="${first}" max="${src.endDate}" value="${it.occurrenceDate > first ? it.occurrenceDate : first}"></label><div id="pieces14"></div><p>Both parts keep their dated sessions, breaks, cancellations and styling. The second part becomes a separate local program.</p><button class="primary" id="splitGo14">Split into two programs</button>`,
    );
    const action = el('splitGo14'),
      field = el('splitDay14');
    field.oninput = () => {
      const day = field.value;
      action.disabled = !day || !field.validity.valid;
      el('pieces14').innerHTML = action.disabled
        ? 'Choose a date inside this program.'
        : [
            [src.startDate, shift(day, -1)],
            [day, src.endDate],
          ]
            .map(([a, b]) => {
              const rows = Object.entries(src.info?.program?.days || {})
                .filter(([k]) => +k >= offsetOf(src.startDate, a) && +k <= offsetOf(src.startDate, b))
                .map(([, v]) => v);
              return `<div class="line14"><b>${a} – ${b}</b>${offsetOf(a, b) + 1} days · ${rows.filter((x) => x.gap).length} breaks · ${rows.filter((x) => x.cancelled || x.sessionCancelled || x.more?.some((r) => r.cancelled)).length} days with cancellations</div>`;
            })
            .join('');
    };
    field.oninput();
    action.onclick = async () => {
      const day = field.value,
        months = await currentMonths();
      if (!action.isConnected || field.value !== day || !field.validity.valid || !api.editable()) return;
      for (const [month, doc] of months)
        if (
          month !== state.doc.month &&
          month >= src.startDate.slice(0, 7) &&
          month <= src.endDate.slice(0, 7) &&
          doc.settings.approved &&
          !state.doc.workingOn
        )
          return alert('Unlock ' + month + ' before splitting.');
      const e = api.desk.personalize(it);
      if (!e) return;
      const a = api.segment14(e, e.startDate, shift(day, -1), e.id),
        b = api.segment14(e, day, e.endDate, crypto.randomUUID());
      b.info = { ...b.info, split14: true };
      for (const k of ['origin', 'national', 'base', 'importKey', 'list14', 'holds14', 'parent'])
        delete b.info[k];
      Object.assign(e, a);
      state.doc.events.push(b);
      for (const [d, keys] of Object.entries(state.doc.settings.dayOrder || {}))
        if (d >= day && d <= b.endDate)
          state.doc.settings.dayOrder[d] = keys.map((key) => (key === it.seriesKey ? 'event-' + b.id : key));
      close();
      api.save('event-split');
    };
  };
  api.itinerary14 = async (it) => {
    const e = it.event;
    if (e.visibility === 'private') return alert('Private events cannot be exported.');
    const months = await currentMonths();
    panel(
      'Program itinerary',
      `<div class="tools14"><select id="who14" aria-label="Itinerary audience">${el('audienceFilter').innerHTML}</select><button class="primary" id="itineraryPDF">Download itinerary PDF</button><span id="countIt14"></span></div><div id="handouts14"></div>`,
      true,
    );
    const who = el('who14'),
      root = el('handouts14'),
      go = el('itineraryPDF');
    who.value = state.filter;
    function draw() {
      root.replaceChildren();
      const rows=itineraryRows(state,api,it,months,who.value);
      const active = rows.some((r) => r[1] || r[2] !== 'Planned break');
      go.disabled = !active;
      if (!active) {
        el('countIt14').textContent = 'No public sessions for this audience.';
        return;
      }
      function addPage() {
        const a = document.createElement('article');
        a.className = 'handout14';
        a.innerHTML = `<small>PROGRAM ITINERARY · ${esc(who.selectedOptions[0]?.text)} · Buffalo time</small><h2>${esc(e.title)}</h2><p>${e.startDate} – ${e.endDate}</p><footer></footer>`;
        root.append(a);
        return a;
      }
      let a = addPage();
      for (const [day, time, title, location, cancel] of rows) {
        const r = document.createElement('div');
        r.innerHTML = `<b>${label(day)}</b><span>${esc(time)}</span><span>${cancel ? '<strong>Cancelled · </strong>' : ''}${esc(title)}${location ? '<small>' + esc(location) + '</small>' : ''}</span>`;
        a.append(r);
        if (a.scrollHeight > a.clientHeight) {
          a = addPage();
          a.append(r);
        }
      }
      [...root.children].forEach(
        (p, i) => (p.querySelector('footer').textContent = i + 1 + ' / ' + root.children.length),
      );
      el('countIt14').textContent = root.children.length + ' page(s)';
    }
    who.onchange = draw;
    draw();
    go.onclick = async () => {
      go.disabled = who.disabled = true;
      try {
        await pdf([...root.children], e.startDate + '-' + who.value + '-itinerary');
      } catch (err) {
        alert(err.message);
      } finally {
        go.disabled = who.disabled = false;
      }
    };
  };
}

export function itineraryRows(state,api,it,months,filter){const e=it.event;const map={},rows=[];
      for (let day = e.startDate; day <= e.endDate; day = shift(day, 1)) {
        const m = day.slice(0, 7);
        if (!map[m]) {
          const base = m === state.doc.month ? state.doc : months.get(m) || { ...state.doc, month: m };
          const copy = api.publicCopy(base, false, false);
          map[m] = makeSchedule(copy, filter);
        }
        const d = e.info?.program?.days?.[offsetOf(e.startDate, day)];
        if(d?.unused15&&d.gap)continue;
        if (d?.gap && !d.private) {
          rows.push([day, '', 'Planned break', '', false]);
          continue;
        }
        const x = map[m][day]?.find((v) => v.seriesKey === it.seriesKey);
        if (!x) continue;
        if(x.phase16)rows.push([day,'',x.phase16.name,'',false]);
        for(const w of x.windows16||[])if(w.name==='Arrival')rows.push([day,w.when,w.name,w.note,false]);
        for (const s of [...(x.sessions || [])].sort((a, b) => a.startTime.localeCompare(b.startTime))) {
          if (s.private || s.hidden) continue;
          rows.push([day, s.when, s.activity || e.title, s.location, s.cancelled]);
        }
        for(const w of x.windows16||[])if(w.name==='Pickup')rows.push([day,w.when,w.name,w.note,false]);
      }
return rows
}
