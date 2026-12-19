import { ledgerFor, parts } from './distribution.js';
import { el, esc } from './planner.js';
import { makeSchedule, today, shortDate } from '../features/schedule.js';
import { series, changesSince, describe } from '../features/planning.js';
import { catalog, readFile } from '../storage/library.js';
import { captureSheet, downloadBlob } from './community.js';
import { pdfImage, encode, verify } from './verification.js';
import { related } from './related.js';

export function windowFor(title, content) {
  const d = document.createElement('dialog');
  d.className = 'compareBox';
  d.innerHTML = `<header><strong>${esc(title)}</strong><button>Close</button></header>${content}`;
  document.body.append(d);
  d.onclose = () => d.remove();
  d.querySelector('header button').onclick = () => d.close();
  d.showModal();
  return d;
}
export async function canvasOf(blob) {
  if (blob.type === 'application/pdf') return pdfImage(blob);
  const image = await createImageBitmap(blob),
    c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  c.getContext('2d').drawImage(image, 0, 0);
  image.close();
  return c;
}
export async function prior(state, proof) {
  const { month, settings } = state.doc,
    shared = settings.shared;
  const marked = [shared?.fileId, ...(shared?.previousFiles || []).slice().reverse()].filter(Boolean);
  if (!marked.length) throw Error('Mark a file shared in Files to set a comparison page.');
  const files = await catalog(month);
  const kind = el('baseFormat13')?.value || '';
  const ledger = ledgerFor(shared, files);
  const best = kind
    ? ledger[proof.filter + '|' + kind]
    : Object.values(ledger)
        .filter((r) => r.filter === proof.filter)
        .sort((a, b) => marked.indexOf(a.fileId) - marked.indexOf(b.fileId))[0];
  if (!best) throw Error('No shared ' + (kind || 'file') + ' copy for this audience yet.');
  for (const id of [best.fileId]) {
    const file = files.find((x) => x.id === id),
      i =
        file?.copies.findIndex(
          (x) => x.filter === proof.filter && parts({ copies: [x] }).some((part) => part.kind === best.kind),
        ) ?? -1;
    if (i >= 0) return { file, snap: file.copies[i], i, kind: best.kind };
  }
  throw Error('There is no archived shared page for this audience.');
}
export async function oldPage({ file, i, kind, weekly = false }) {
  const blob = await readFile(file.month, file);
  if (!file.file.endsWith('.zip')) return canvasOf(blob);
  const bytes = await blob.arrayBuffer(),
    view = new DataView(bytes),
    entries = [];
  for (let n = 0; n + 30 < bytes.byteLength && view.getUint32(n, true) === 0x04034b50; ) {
    const len = view.getUint32(n + 18, true),
      size = view.getUint16(n + 26, true),
      from = n + 30 + size + view.getUint16(n + 28, true);
    const name = new TextDecoder().decode(bytes.slice(n + 30, n + 30 + size));
    if (!len || from + len > bytes.byteLength || view.getUint16(n + 8, true))
      throw Error('This archive uses a different ZIP format.');
    entries.push({ name, from, len });
    n = from + len;
  }
  const record = file.copies[i];
  if (weekly) {
    const list = entries.filter(
      (x) =>
        /-week-\d+/.test(x.name) &&
        (record.entries14
          ? record.entries14.includes(x.name)
          : x.name.startsWith(
              entries
                .filter((t) => t.name.endsWith('.png') && !/-week-\d+/.test(t.name))
                [i]?.name.slice(0, -4) + '-week-',
            )),
    );
    if (!list.length) throw Error('No archived weeks');
    return list.map((x) => blob.slice(x.from, x.from + x.len, 'image/png'));
  }
  if (record.entries14) {
    const hit = entries.find((x) => record.entries14.includes(x.name));
    if (!hit) throw Error('No matching page in this archive.');
    return canvasOf(
      blob.slice(hit.from, hit.from + hit.len, hit.name.endsWith('.png') ? 'image/png' : 'application/pdf'),
    );
  }
  const png =
      !['pdf', 'tagged'].includes(kind) &&
      entries.filter((x) => x.name.endsWith('.png') && !/-week-\d+/.test(x.name))[i],
    entry = png || entries.filter((x) => x.name.endsWith('.pdf'))[i];
  if (!entry) throw Error('The archived page is unavailable.');
  return canvasOf(blob.slice(entry.from, entry.from + entry.len, png ? 'image/png' : 'application/pdf'));
}
function compare(a, b, caption) {
  const dialog = windowFor(
    'Last shared page and current proof',
    `<div class="compareButtons"><strong>${esc(caption)}</strong><label><input id="pixelDiff" type="checkbox" checked> Highlight differences</label><button id="blinkPage">Switch view · Hold Space for original</button><button id="diffZoom">Zoom</button></div><div class="pairView"><div>Shared</div><div>New proof</div></div>`,
  );
  const parent = dialog.querySelector('.pairView'),
    diff = document.createElement('canvas');
  diff.width = b.width;
  diff.height = b.height;
  const ctx = diff.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(a, 0, 0, b.width, b.height);
  const prev = ctx.getImageData(0, 0, b.width, b.height).data;
  ctx.drawImage(b, 0, 0);
  const next = ctx.getImageData(0, 0, b.width, b.height).data;
  ctx.fillStyle = 'rgba(255,134,0,.35)';
  for (let y = 0; y < b.height; y += 18)
    for (let x = 0; x < b.width; x += 18) {
      let changed = 0;
      for (let j = y; j < Math.min(y + 18, b.height); j++)
        for (let k = x; k < Math.min(x + 18, b.width); k++) {
          const idx = 4 * (j * b.width + k);
          if (
            Math.abs(prev[idx] - next[idx]) +
              Math.abs(prev[idx + 1] - next[idx + 1]) +
              Math.abs(prev[idx + 2] - next[idx + 2]) >
            95
          )
            changed++;
        }
      if (changed > 7) ctx.fillRect(x, y, 18, 18);
    }
  parent.children[0].append(a);
  parent.children[1].append(diff);
  const render = () =>
    parent.children[1].replaceChildren(
      'New proof',
      el('pixelDiff').checked && !parent.classList.contains('blink') ? diff : b,
    );
  el('pixelDiff').onchange = render;
  el('blinkPage').onclick = () => {
    parent.classList.toggle('blink');
    render();
  };
  el('diffZoom').onclick = () => parent.classList.toggle('zoomed');
  let was = false;
  dialog.onkeydown = (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) {
        was = parent.classList.contains('blink');
        parent.classList.add('blink', 'old');
        render();
      }
    }
  };
  dialog.onkeyup = (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      parent.classList.remove('old');
      parent.classList.toggle('blink', was);
      render();
    }
  };
}
async function correction({ file, snap }, proof, state) {
  const changes = changesSince(snap.rows, proof.snap.rows);
  if (!changes.length) throw Error('No public event details changed for this audience.');
  const rows = [],
    c = document.createElement('canvas'),
    ctx = c.getContext('2d');
  ctx.font = '28px Arial';
  const add = (s, kind) => {
    let line = '';
    for (const word of s.split(/\s+/)) {
      if (ctx.measureText(line + ' ' + word).width > 1040) {
        rows.push([line, kind]);
        line = '';
      }
      line += (line ? ' ' : '') + word;
    }
    rows.push([line, kind]);
  };
  for (const { kind, a, b } of changes) {
    add(kind, 'title');
    if (a) add('Previously · ' + describe(a), 'old');
    if (b) add('Now · ' + describe(b), 'new');
  }
  c.width = 1200;
  c.height = 225 + rows.length * 47;
  if (c.height > 16000) throw Error('Too many changes for one correction card. Use the full calendar.');
  ctx.fillStyle = '#f9fcfa';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#0b514b';
  ctx.fillRect(0, 0, 1200, 144);
  ctx.fillStyle = 'white';
  ctx.font = 'bold 44px Arial';
  ctx.fillText('Calendar update · ' + state.doc.title, 52, 62, 1090);
  ctx.font = '26px Arial';
  ctx.fillText(today() + '   /   ' + proof.filter + '   /   Changes since ' + file.name, 54, 111, 1090);
  rows.forEach(([s, k], i) => {
    ctx.fillStyle = k === 'old' ? '#536879' : k === 'title' ? '#097563' : '#092f42';
    ctx.font = (k === 'title' ? 'bold ' : '') + '28px Arial';
    ctx.fillText(s, 54, 203 + i * 47, 1090);
  });
  const d = windowFor(
    'Review public corrections',
    `<button id="saveCard" class="primary">Download correction PNG</button>`,
  );
  c.style.cssText = 'display:block;margin:12px auto;max-width:min(880px,100%)';
  d.append(c);
  el('saveCard').onclick = async () =>
    downloadBlob(await encode(c), 'Buffalo-' + state.doc.month + '-changes-' + today() + '.png');
}
async function alternative(proof, opts, api, change) {
  const candidates = series(makeSchedule(proof.copy, proof.filter))
    .filter((it) => it.program)
    .sort((a, b) => b.event.title.length - a.event.title.length);
  if (!candidates.length) throw Error('This audience has no multi-day programs.');
  const d = windowFor(
    'Move long titles to the key for this export',
    `<div id="fitChoices">${candidates.map((x, i) => `<label><input type="checkbox" ${opts.compact?.[x.seriesKey] || (!opts.compact && i === 0) ? 'checked' : ''}>${esc(x.event.title)}</label>`).join('')}</div><div class="compareButtons"><span id="fitGain"></span><button disabled id="applyFit" class="primary">Apply to export</button></div><div class="pairView"><div>Current page</div><div>Alternative</div></div>`,
  );
  const pair = d.querySelector('.pairView');
  pair.children[0].append(await canvasOf(proof.full));
  if (!d.open) return;
  let revision = 0,
    newMap;
  async function render() {
    const rev = ++revision;
    el('applyFit').disabled = true;
    el('fitGain').textContent = 'Measuring the alternative…';
    const compact = { ...opts.compact };
    [...d.querySelectorAll('#fitChoices input')].forEach((n, i) => {
      const k = candidates[i].seriesKey;
      if (n.checked) compact[k] = true;
      else delete compact[k];
    });
    const copy = { ...proof.copy, compact },
      result = await captureSheet(api.snapshot(copy, proof.filter), 2, opts.gray, opts);
    if (!d.open || rev !== revision) return;
    const alt = await canvasOf(result.blob);
    if (!d.open || rev !== revision) return;
    newMap = compact;
    pair.children[1].replaceChildren('Alternative', alt);
    const before = proof.result.inventory,
      after = result.inventory;
    const freed = before.weekSpace.map((h, i) => h - after.weekSpace[i]);
    const net =
      freed.reduce((a, b) => a + b, 0) +
      (before.corner ? 0 : before.height) -
      (after.corner ? 0 : after.height);
    const errors = verify(copy, proof.filter, result);
    el('fitGain').textContent =
      'Week savings · ' +
      freed.map((n, i) => 'W' + (i + 1) + ' ' + n + ' px').join(' / ') +
      ' · Net ' +
      net +
      ' px · ' +
      result.clipped.length +
      ' crowded dates' +
      (errors.length ? ' · ' + errors[0] : '');
    el('applyFit').disabled = !!errors.length;
  }
  el('fitChoices').onchange = () => render().catch((e) => alert(e.message));
  el('applyFit').onclick = () => {
    opts.compact = newMap;
    d.close();
    change();
  };
  await render();
}
export function outputTools(state, api, opts, get, change) {
  for (const [id, run] of Object.entries({
    fitKey: (p) => alternative(p, opts, api, change),
    comparePages: async (p) => {
      const old = await prior(state, p);
      compare(
        await oldPage(old),
        await canvasOf(['pdf', 'tagged'].includes(old.kind) ? p.full : p.blob),
        old.file.name + ' · ' + old.kind.toUpperCase() + ' · ' + p.filter,
      );
    },
    changeCard: async (p) => correction(await prior(state, p), p, state),
    relatedMonths: (p) => related(state, api, opts, p, windowFor, canvasOf),
    verifyReport: (p) =>
      windowFor(
        'Public entries and references',
        `<p>${p.snap.rows.length} public date and session entries · ${p.result.inventory.bands.length} banner segments · ${p.result.inventory.keys.length} numbered descriptions.</p><p>${esc(p.issues.join(' / ') || 'All expected entries and references matched the page.')}</p><p>The download check also decodes the PNG and checks the calendar image embedded in each PDF.</p>`,
      ),
  })) {
    el(id).onclick = async () => {
      if (!get()) return;
      try {
        await run(get());
      } catch (err) {
        alert(err.message);
      }
    };
  }
}
