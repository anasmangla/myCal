import { el, esc, panel } from './planner.js';
import { communityPreview, captureSheet, downloadBlob } from './community.js';
import { calendarText, rangeEvents } from '../features/calendar-file.js';
import { downloadText } from '../utils/dom.js';
import { revision, clock, longDate, shortDate, makeSchedule, tentative } from '../features/schedule.js';

function publicCopy(doc, include, images) {
  const copy = structuredClone(doc);
  copy.community=!include;
 delete copy.correction;
 copy.protectedCells=Object.entries(copy.cells).filter(([,c])=>c.plainText||c.richTextHtml||c.attachments?.length||c.backgroundColor).map(([k])=>k);
  if (!include) copy.events = copy.events.filter((e) => e.visibility !== 'private');
  for (const [date, c] of Object.entries(copy.cells)) {
    if (c.visibility === 'private' && !include) delete copy.cells[date];
    else
      c.attachments = images
        ? (c.attachments || []).filter((id) => include || copy.attachments[id]?.visibility !== 'private')
        : [];
  }
  copy.unscheduled = [];
  delete copy.settings.desk16;delete copy.settings.follow15;delete copy.settings.removed14;
  for(const e of copy.events)if(e.info){delete e.info.holds14;delete e.info.lastImport15}
  copy.settings.reviews = {};
  return copy;
}
function addDetailPages(sheet, rows, doc) {
  const article = document.createElement('article');
  article.className = 'detailPages';
  const index = new Map();
  let entries = '';
  for (const date of Object.keys(rows).sort()) {
    const list = rows[date];
    if (!list.length) continue;
    const n = index.size + 1;
    index.set(date, n);
    entries += `<section><h3>${n}. ${esc(longDate(date))}</h3>${list.map((it) => `<div>${it.cancelled?'Cancelled · ':''}${esc(it.displayText)} ${(it.session?.startTime||it.event.startTime) ? '' : ' · ' + esc(it.when)}${!it.session && it.isUsaJamaat && it.location ? ' · ' + esc(it.location) : ''}${it.isTentative ? ' · Tentative' : ''}${it.review ? ' · Review overlap' : ''}</div>`).join('')}</section>`;
  }
  sheet.querySelector('.programKey')?.remove();
  sheet.classList.add('numbered');
  sheet.querySelectorAll('.weekband,.event-chip').forEach((b) => b.remove());
  for (const cell of sheet.querySelectorAll('[data-in-month="true"]')) {
    const num = index.get(cell.dataset.date);
    cell.style.setProperty('--slots', 0);
    cell.style.removeProperty('--barGap');
    if (num) cell.querySelector('.event-list').innerHTML = `<strong>See #${num}</strong>`;
  }
  sheet.querySelector('.month-grid').style.gridTemplateRows =
    'repeat(' + sheet.querySelectorAll('.day-cell').length / 7 + ',1fr)';
  const notes = Object.entries(doc.cells)
    .filter(([, c]) => c.plainText)
    .map(([key, c]) => `<section><h3>${esc(key)}</h3>${esc(c.plainText)}</section>`)
    .join('');
  article.innerHTML = `<h2>${esc(doc.title)} · Event details</h2><p>${esc(sheet.querySelector('.stamp').textContent)}</p>${entries}${notes}`;
  return article;
}
function paperCopy(root) {
  const paper = el('paper');
  paper.replaceChildren(...Array.from(root.children, (n) => n.cloneNode(true)));
}
export function bindPublication(state, api) {
  api.publicCopy=publicCopy;
  el('exportImageBtn').onclick=()=>api.exportDesk({format:'png'});
  el('communityBtn').onclick = el('exportPDFBtn').onclick = () => communityPreview(state, api, publicCopy);
  // Calendar clients cannot complete the browser challenge on the Anasonix domain.
  const subscription = /^(www\.)?anasonix\.com$/i.test(location.hostname)
    ? 'https://anasmangla.github.io/myCal/calendar.ics'
    : new URL('calendar.ics', document.baseURI).href;
  el('subscribeBtn').onclick = () => {
    panel(
      'Follow the public schedule',
      `<p>2027 USA Jama’at events and 2026 Buffalo classes, plus no-class notices. The 2027 Tahir Academy dates are national. The subscription excludes personal changes, notes and images.</p>
    <p>In your calendar app, choose Subscribe from URL and paste this address. Your app controls the refresh interval.</p>
    <input id="feedLink" aria-label="Subscription URL" readonly value="${esc(subscription)}"><div class="panelActions"><button id="copyFeed" class="primary">Copy URL</button><a href="${esc(subscription.replace(/^https?:/, 'webcal:'))}">Open calendar app ↗</a></div>`,
    );
    el('copyFeed').onclick = async () => {
      el('feedLink').select();
      if (await api.copy(subscription)) el('copyFeed').textContent = 'Copied';
    };
  };
  let printing = false;
  window.addEventListener('beforeprint', () => {
    if (!printing) el('paper').replaceChildren(api.snapshot(publicCopy(state.doc, false, false)));
  });
  window.addEventListener('afterprint', () => {
    printing = false;
    el('paper').replaceChildren();
  });
  function preview(mode) {
    const share = mode === 'share',
      ics = mode === 'ics',
      print = mode === 'print';
    const priv = [
      ...state.doc.events.filter((e) => e.visibility === 'private').map((e) => e.title),
      ...Object.entries(state.doc.cells)
        .filter(([, c]) => c.visibility === 'private')
        .map(([d]) => 'Notes & images · ' + d),
      ...Object.values(state.doc.attachments)
        .filter((a) => a.visibility === 'private')
        .map((a) => a.name),
    ];
    const title = {
      share: 'Share preview',
      print: 'Print preview',
      ics: 'Calendar file preview',
      image: 'Image preview',
    }[mode];
    panel(
      title,
      `<div class="options"><b>${esc(state.filter === 'All' ? 'All audiences' : state.filter)}</b>
    ${print ? '<label><input type="checkbox" id="large"> Large print + numbered details</label>' : ''}
    ${ics ? '<label><input type="checkbox" id="daily"> Separate daily entries</label>' : '<label><input type="checkbox" id="images"> Include images</label>'}
    <label><input type="checkbox" id="private"> Include private items (${priv.length})</label></div>
    <p id="privacy" role="status"></p><div class="panelActions"><button id="sendCopy" class="primary">${print ? 'Print / Save PDF' : ics ? 'Download ICS' : 'Download image'}</button>
    ${share ? '<button id="copyText">Copy message</button><button id="native">Share message</button><a id="whatsapp" target="_blank" rel="noopener">WhatsApp ↗</a>' : ''}</div>
    ${share ? '<label class="outgoing">Message preview<textarea id="message" rows="5" readonly></textarea></label>' : ''}
    <div class="proof" id="proof"></div>`,
      true,
    );
    let data;
    const refresh = () => {
      const include = el('private').checked;
      const doc = publicCopy(state.doc, include, el('images')?.checked);
      const proof = el('proof');
      const warn = el('privacy');
      warn.className = include && priv.length ? 'notice' : 'small';
      warn.textContent =
        include && priv.length
          ? 'Private selection enabled · ' + priv.join(' · ')
          : 'Private entries excluded. Check this preview before sharing.';
      const rows = rangeEvents(doc, state.filter, el('daily')?.checked);
      const label = doc.title + (state.filter === 'All' ? '' : ' · ' + state.filter);
      if (ics) {
        data = calendarText(rows, label);
        proof.innerHTML =
          `<h3>${rows.length} entries · Eastern local time</h3>` +
          rows
            .map(
              (e) =>
                `<p>${esc(e.startDate + (e.endDate !== e.startDate ? ' – ' + e.endDate : ''))} · <b>${esc(e.title)}</b> · ${esc(clock(e))}<small>${esc(e.notes)}</small></p>`,
            )
            .join('');
        return;
      }
      const sheet = api.snapshot(doc);
      proof.replaceChildren(sheet);
      if (el('large')?.checked) proof.append(addDetailPages(sheet, makeSchedule(doc, state.filter), doc));
      if (share) {
        const message = [
          label,
          sheet.querySelector('.stamp').textContent,
          ...rows.map((e) =>
            [
              shortDate(e.startDate) + (e.startDate === e.endDate ? '' : '–' + shortDate(e.endDate)),
              e.title,
              clock(e),
              e.location,
              tentative(e) && !e.title.includes('Tentative') ? 'Tentative' : '',
            ]
              .filter(Boolean)
              .join(' · '),
          ),
          ...Object.entries(doc.cells)
            .filter(([, c]) => c.plainText)
            .map(([d, c]) => d + ' · ' + c.plainText),
        ].join('\n');
        el('message').value = message;
        el('copyText').onclick = async () => {
          if (await api.copy(message)) el('copyText').textContent = 'Copied';
        };
        el('native').hidden = !navigator.share;
        el('native').onclick = () => navigator.share({ title: label, text: message }).catch(() => {});
        el('whatsapp').href = 'https://wa.me/?text=' + encodeURIComponent(message);
      }
    };
    el('plannerDialog')
      .querySelectorAll('input')
      .forEach((box) => (box.onchange = refresh));
    refresh();
    el('sendCopy').onclick = async (e) => {
      if (print) {
        paperCopy(el('proof'));
        printing = true;
        window.print();
        printing = false;
        return;
      }
      if (ics) return downloadText('mycal-' + state.doc.month + '.ics', data, 'text/calendar;charset=utf-8');
      const button = e.currentTarget;
      button.disabled = true;
      const node = el('proof').firstElementChild;
      try {
        const { blob } = await captureSheet(node);
        downloadBlob(blob, api.edition()+'.png');
      } catch (err) {
        el('privacy').textContent = 'Image could not be created. Try Print / Save PDF.';
      } finally {
        button.disabled = false;
      }
    };
  }
  for (const [id, mode] of Object.entries({
    shareBtn: 'share',
    openShareGuideBtn: 'share',
    exportIcsBtn: 'ics',
    printBtn: 'print',

  })) {
    el(id).onclick = () => preview(mode);
  }
}
