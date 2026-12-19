import { labels, parts } from '../features/distribution.js';
export { parts, ledgerFor, updateLedger } from '../features/distribution.js';
import { el, esc, panel, close } from './planner.js';
import { today } from '../features/schedule.js';
export function markParts(file, current, api) {
  const list = parts(file);
  panel(
    'Record copies sent',
    `<p>${esc(file.file)} · Choose the copies you shared. The other comparison files stay in place.</p><label>Shared on · Eastern date<input type="date" id="dateShared13" value="${today()}" max="${today()}"></label>${list.map(({ key, copy, kind }, i) => `<label class="sortBand"><input type="checkbox" data-sharepart="${i}"> ${esc(copy.filter)} · ${labels[kind]} · ${current[key] ? 'Last sent ' + esc(current[key].day) + ' · ' + esc(current[key].name) : 'First copy'}</label>`).join('')}<div class="panelActions"><button id="shareBack13">Back to Files</button><button id="recordParts13" class="primary">Record selected</button></div>`,
  );
  el('shareBack13').onclick = api.openArchive;
  el('recordParts13').onclick = async () => {
    const chosen = [...document.querySelectorAll('[data-sharepart]:checked')].map(
      (b) => list[+b.dataset.sharepart],
    );
    const date = el('dateShared13');
    if (!chosen.length || !date.value || !date.reportValidity())
      return alert('Check the date and select at least one copy.');
    try {
      if (await api.markFile(file, chosen, date.value)) await api.openArchive();
    } catch (e) {
      alert(e.message);
    }
  };
}
export async function showLedger(box, ledger, files, check, api) {
  const rows = Object.values(ledger).sort(
    (a, b) => a.filter.localeCompare(b.filter) || a.kind.localeCompare(b.kind),
  );
  if (!rows.length) return;
  box.innerHTML = `<details open><summary>Distribution by audience & format</summary>${rows.map((r, i) => `<div class="sortBand"><div><strong>${esc(r.filter)} · ${labels[r.kind]} · revision ${r.revision}</strong><small> ${esc(r.name)} · ${esc(r.day)}</small><div id="issue13${i}">Checking…</div></div><button id="remake13${i}">Reissue</button></div>`).join('')}</details>`;
  for (const [i, r] of rows.entries()) {
    const snap = files.find((f) => f.id === r.fileId)?.copies.find((c) => c.filter === r.filter);
    const diff = snap ? await check({ copies: [snap] }) : 'Archived copy unavailable';
    if (!box.isConnected) return;
    const b = el('remake13' + i),
      n = el('issue13' + i);
    n.textContent = diff ? 'Review · ' + diff : 'Current';
    n.classList.toggle('fileWarning', !!diff);
    b.disabled = !snap;
    b.onclick = () => api.exportDesk({ ...snap.settings, filter: r.filter, batch: [], format: r.kind });
  }
}
