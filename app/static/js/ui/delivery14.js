import { el, esc } from './planner.js';
import { weeklyFiles } from './press.js';
import { canvasOf, windowFor, oldPage } from './output-tools.js';
import { comparePaper, proofread } from './proof14.js';
import { captureSheet, pdfFromImage } from './community.js';
import { makeSchedule, shortDate } from '../features/schedule.js';
import { prepareSports } from '../features/sports.js';
import { ordered, changesSince, describe } from '../features/planning.js';
import { verify, scaled, verifyFile } from './verification.js';
import { releaseSnapshot, changedRelease } from './files.js';
import { taggedEdition } from './tagged.js';
import { catalog } from '../storage/library.js';
import { parts, labels, ledgerFor } from '../features/distribution.js';
import { bundle } from '../features/package.js';

const slug = (s) => s.replace(/[^a-zA-Z0-9]+/g, '-');
function thumb(parent, blob, label, caption) {
  const card = document.createElement('article'),
    b = document.createElement('button'),
    img = document.createElement('img');
  img.alt = label;
  img.src = URL.createObjectURL(blob);
  parent.closest('dialog').addEventListener('close', () => URL.revokeObjectURL(img.src), { once: true });
  b.append(img);
  card.append(b);
  card.insertAdjacentHTML('beforeend', caption);
  parent.append(card);
  b.onclick = async () => {
    const d = windowFor(label, '<p>Click the image to switch between fit and actual pixels.</p>');
    const c = await canvasOf(blob);
    c.style.width = '100%';
    c.style.cursor = 'zoom-in';
    c.onclick = () => (c.style.width = c.style.width === '100%' ? 'auto' : '100%');
    d.append(c);
  };
  return card;
}
async function reviewWeeks(p, api, opts, change) {
  const d = windowFor(
      'Weekly image review · ' + p.filter,
      '<div class="tools14"><b id="weekStatus14">Building weekly images…</b><button id="useWeeks14" disabled>Use selected weeks</button></div><section class="thumbs14"></section>',
    ),
    grid = d.querySelector('section');
  thumb(grid, p.blob, 'Full month', '<b>Full month · included</b>');
  const weeks = await weeklyFiles(p, api, opts, 'Proof', true);
  if (!d.open) return;
  for (const w of weeks)
    thumb(
      grid,
      w.blob,
      w.weekLabel,
      `<label><input type="checkbox" value="${w.dates[0]}" ${w.skipped ? '' : 'checked'}> ${w.weekLabel}</label><p>${esc(w.issues.join(' / ') || 'Fit and entries checked')}</p>`,
    );
  el('weekStatus14').textContent = 'Open a thumbnail at full size. Uncheck any week to exclude it.';
  el('useWeeks14').disabled = false;
  el('useWeeks14').onclick = () => {
    const skip = [...grid.querySelectorAll('input:not(:checked)')].map((n) => n.value);
    if (skip.length === weeks.length) return alert('Include a week or choose the monthly PNG instead.');
    (opts.omitWeeks14 ??= {})[p.filter] = skip;
    d.close();
    el('proofFormat').value = 'weeks';
    change();
  };
}
function samePixels(x, y) {
  if (x.width !== y.width || x.height !== y.height) return false;
  const bytes = (c) => new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer);
  const l = bytes(x),
    r = bytes(y);
  for (let i = 0; i < l.length; i++) if (l[i] !== r[i]) return false;
  return true;
}
async function difference(item, ledger, archives) {
  const { filter, kind, snap, images } = item,
    key = filter + '|' + kind,
    entry = ledger[key];
  if (!entry) return 'New copy · no matching shared file';
  const file = archives.find((f) => f.id === entry.fileId);
  const old = file && parts(file).find((r) => r.key === key)?.copy;
  if (!old) return 'Review · the shared archive is unavailable';
  const source = { file, i: file.copies.indexOf(old), kind };
  try {
    const weeks = kind === 'weeks';
    const prev = weeks ? await oldPage({ ...source, weekly: true }) : [await oldPage(source)];
    let changed = prev.length !== images.length;
    for (let i = 0; !changed && i < prev.length; i++) {
      const a = weeks ? await canvasOf(prev[i]) : prev[i],
        b = await canvasOf(images[i].blob);
      changed = !samePixels(a, b);
    }
    const delta = changesSince(old.rows, snap.rows);
    const settingChanges = [];
    for (const [k, label] of Object.entries({
      paper: 'Paper',
      gameLook: 'Game layout',
      gameMarks: 'Team logos',
      leagues: 'Games',
      gray: 'Grayscale',
      bilingual: 'Translations',
      images: 'Images',
      heights: 'Week heights',
      notes14: 'Numbered notes',
      wraps: 'Line breaks',
      compact: 'Banner layout',
      ...(weeks ? { omitWeeks14: 'Selected weeks' } : {}),
      ...(kind === 'pdf' || kind === 'tagged' ? { lowInk: 'Low ink' } : { cap: 'Image size' }),
    })) {
      const get = (v) => (k === 'omitWeeks14' ? v?.[filter] || [] : (v ?? null));
      if (JSON.stringify(get(old.settings[k])) !== JSON.stringify(get(snap.settings[k])))
        settingChanges.push(label);
    }
    const maps =
      ['pdf', 'tagged'].includes(kind) &&
      JSON.stringify(old.settings.approvedMaps || {}) !== JSON.stringify(snap.settings.approvedMaps || {});
    if (!changed && !maps && !(kind === 'tagged' && delta.length)) return '';
    const dates = [...new Set([...Object.keys(old.dates), ...Object.keys(snap.dates)])].filter(
      (day) => old.dates[day] !== snap.dates[day],
    );
    return (
      'Since ' +
      entry.day +
      ' · ' +
      [
        settingChanges.join(', '),
        maps ? 'Venue links changed' : '',
        ...delta
          .slice(0, 4)
          .map((r) => r.kind + ' · ' + [r.a, r.b].filter(Boolean).map(describe).join(' → ')),
        dates.length ? 'Changed dates · ' + dates.map(shortDate).join(', ') : '',
      ]
        .filter(Boolean)
        .join(' / ') +
      (settingChanges.length || delta.length || dates.length || maps
        ? ''
        : 'Page appearance, size or selected weeks changed')
    );
  } catch (err) {
    return 'Review · could not compare the old file. ' + err.message;
  }
}
async function generate(state, api, settings, filter, kind, stem) {
  const opts = { ...settings, filter, format: kind, batch: [] };
  const copy = api.publicCopy(state.doc, false, opts.images);
  Object.assign(copy, {
    compact: opts.compact,
    proofLeagues: opts.leagues,
    showUrdu: opts.bilingual,
    proofPaper: opts.paper,
    gameLook: opts.gameLook,
  });
  await prepareSports(copy.month, opts.leagues);
  const rows = ordered(makeSchedule(copy, filter));
  if (opts.bilingual && rows.some((x) => !x.event.info?.urdu))
    throw Error('Complete the approved Urdu titles first.');
  const snap = await releaseSnapshot(copy, filter, opts, api.layout());
  const pdf = ['pdf', 'tagged'].includes(kind);
  const result = await captureSheet(api.snapshot(copy, filter), 3, opts.gray, {
    ...opts,
    inkPage: pdf && opts.lowInk,
  });
  const errors = verify(copy, filter, result);
  if (errors.length) throw Error(errors.join(' / '));
  let images, files;
  if (kind === 'weeks') {
    images = files = await weeklyFiles({ copy, filter, result }, api, opts, stem);
    snap.weeklyOnly = true;
  } else {
    const image = pdf ? result.blob : (await scaled(result, opts.cap)).blob;
    const blob =
      kind === 'tagged'
        ? await taggedEdition(image, copy, filter, api.layout(), result.links)
        : pdf
          ? await pdfFromImage(image, opts.paper, result.links)
          : image;
    await verifyFile(blob, kind, image);
    files = [{ name: stem + (kind === 'tagged' ? '-tagged.pdf' : '.' + kind), blob }];
    images = [{ blob: image }];
  }
  snap.entries14 = files.map((f) => f.name);
  return { filter, kind, snap, files, images, crowd: result.clipped.map(shortDate).join(', ') };
}
function queue(state, api, opts, audiences) {
  const month = state.doc.month,
    stem = api.edition(),
    config = api.desk.config;
  const values = Object.entries(labels),
    saved = config.delivery14 || [];
  const d = windowFor(
    'Monthly delivery checklist · ' + month,
    `<p>Choose one or more formats per audience. Each uses the current proof settings or a saved export preset. Week selections and notes apply to this month only.</p>
 <div class="queue14">${audiences.map(({ key, name }, i) => `<div data-plan14="${i}"><b>${esc(name)}</b>${values.map(([k, label]) => `<label><input type="checkbox" value="${k}" ${(saved.length ? saved.some((x) => x.filter === key && x.kind === k) : opts.filter === key && k === 'pdf') ? 'checked' : ''}> ${label}</label>`).join('')}<select aria-label="Preset for ${esc(name)}"><option value="">Current proof</option>${(config.presets || []).map((pr) => `<option ${saved.find((x) => x.filter === key)?.preset === pr.name ? 'selected' : ''}>${esc(pr.name)}</option>`).join('')}</select></div>`).join('')}</div>
 <div class="tools14"><button id="savePlan14">Save for future months</button><button id="buildPlan14">Build &amp; compare</button><button id="changed14" disabled>Select changed copies</button><button id="zip14" disabled>Download selected ZIP</button></div><p role="status" id="progress14"></p><div id="copies14"></div>`,
  );
  const root = el('copies14'),
    msg = el('progress14'),
    zip = el('zip14'),
    only = el('changed14'),
    build = el('buildPlan14'),
    inputs = d.querySelector('.queue14');
  const plan = () =>
    [...inputs.querySelectorAll('input:checked')].map((v) => {
      const line = v.closest('[data-plan14]');
      return {
        filter: audiences[+line.dataset.plan14].key,
        kind: v.value,
        preset: line.querySelector('select').value,
      };
    });
  const reset = () => {
    root.replaceChildren();
    zip.disabled = only.disabled = true;
    msg.textContent = '';
  };
  inputs.onchange = reset;
  el('savePlan14').onclick = () => {
    if (api.desk.settings({ delivery14: plan() }))
      msg.textContent = 'Checklist saved. Reopen it from any month.';
  };
  const lock = (b) => {
    build.disabled = b;
    inputs.querySelectorAll('input,select').forEach((v) => (v.disabled = b));
  };
  let built = [];
  build.onclick = async () => {
    const list = plan();
    reset();
    if (!list.length) {
      msg.textContent = 'Choose a format and audience.';
      return;
    }
    lock(true);
    built = [];
    try {
      const archives = await catalog(month),
        ledger = ledgerFor(state.doc.settings.shared, archives);
      for (const { filter, kind, preset } of list) {
        if (!d.open) return;
        const label = filter + ' · ' + labels[kind];
        msg.textContent = 'Checking ' + label + '…';
        const sec = document.createElement('section');
        sec.className = 'release14';
        root.append(sec);
        try {
          const options = structuredClone({
            ...opts,
            ...(config.presets || []).find((p) => p.name === preset)?.options,
          });
          const item = await generate(state, api, options, filter, kind, stem + '-' + slug(filter));
          const reason = await difference(item, ledger, archives);
          if (!d.open) return;
          sec.innerHTML = `<label><input type="checkbox" ${reason ? 'checked' : ''}> <b>${esc(label)}</b></label> · ${esc(reason || 'Unchanged against last shared file')} ${item.crowd ? ' · Check fit on ' + esc(item.crowd) : ''}<div class="thumbs14"></div>`;
          for (const x of item.images)
            thumb(sec.querySelector('div'), x.blob, label, esc(x.weekLabel || label));
          built.push({ ...item, reason, check: sec.querySelector('input') });
        } catch (error) {
          sec.textContent = label + ' · ' + error.message;
        }
      }
      msg.textContent =
        built.length +
        ' of ' +
        list.length +
        ' copies ready. Review the selected files. Downloads do not mark them shared.';
      zip.disabled = only.disabled = !built.length;
    } catch (err) {
      msg.textContent = err.message;
    } finally {
      lock(false);
    }
  };
  only.onclick = () => built.forEach((r) => (r.check.checked = !!r.reason));
  zip.onclick = async () => {
    const items = built.filter((r) => r.check.checked);
    if (!items.length) return (msg.textContent = 'Select at least one copy.');
    if (state.doc.workingOn) return (msg.textContent = 'Approve the correction before exporting.');
    lock(true);
    zip.disabled = only.disabled = true;
    try {
      for (const r of items)
        if (state.doc.month !== month || (await changedRelease(state, api, { copies: [r.snap] })))
          throw Error('The draft changed. Rebuild your checklist.');
      const bundleFile = await bundle(items.flatMap((x) => x.files));
      if (!d.open) return;
      await api.saveRelease(
        bundleFile,
        stem + '-delivery.zip',
        items.map((x) => x.snap),
        stem,
      );
      msg.textContent = 'Saved to Files. Record the copies shared there after you send them.';
    } catch (err) {
      msg.textContent = err.message;
    } finally {
      zip.disabled = only.disabled = false;
      lock(false);
    }
  };
}
export function bindDelivery(state, api, opts, get, change, audiences) {
  const note = el('noteMode14'),
    wrap = el('wrapMode');
  note.onchange = () => {
    if (note.checked) wrap.checked = false;
  };
  wrap.onchange = () => {
    if (wrap.checked) note.checked = false;
  };
  el('clearNotes14').onclick = () => {
    opts.notes14 = {};
    change();
  };
  el('queue14').onclick = () => queue(state, api, opts, audiences);
  for (const [id, fn] of [
    ['compare14', comparePaper],
    ['proofread14', proofread],
    ['weeks14', reviewWeeks],
  ]) {
    el(id).onclick = async () => {
      const p = get();
      if (!p) return alert('Wait for the current proof to finish.');
      try {
        await fn(p, api, opts, change);
      } catch (err) {
        document.querySelector('dialog.compareBox[open]:last-of-type')?.close();
        alert(err.message);
      }
    };
  }
}
