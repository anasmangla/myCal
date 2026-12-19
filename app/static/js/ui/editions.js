import { el, esc, close } from './planner.js';
import { makeSchedule, shortDate } from '../features/schedule.js';
import { series, changesSince, publicList, describe } from '../features/planning.js';
import { captureSheet } from './community.js';
import { waitForServer } from '../storage/cloud.js';
import { flushed } from '../storage/persistence.js';

async function logoData(file) {
  if (file.size > 6000000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw Error('Choose a PNG, JPEG or WebP smaller than 6 MB.');
  const image = await createImageBitmap(file);
  const c = document.createElement('canvas'),
    ratio = Math.min(1, 256 / Math.max(image.width, image.height));
  c.width = Math.max(1, Math.round(image.width * ratio));
  c.height = Math.max(1, Math.round(image.height * ratio));
  c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
  image.close();
  return c.toDataURL();
}
export function bindEditions(
  state,
  api,
  { config, settings, eventInfo, view, bar, btn, field, line, fail, on, value, editable },
) {
  const brand = () => config.layout || {};
  const doc = () => state.doc,
    clean = () => api.publicCopy(doc(), false, false);
  api.layout = brand;
  api.tools.branding = () => {
    const b = brand();
    view(
      'Community layout',
      `<p>Use the same header on every community copy. Leave a field blank to keep the standard layout.</p>
   <div class="deskGrid">${field('branchName', 'Community name', b.name, 'text', 'maxlength="64"')}${field('branchContact', 'Public contact or footer', b.contact, 'text', 'maxlength="76"')}</div>
   <div class="studioLine"><img width="72" height="72" style="object-fit:contain" id="logoSample" alt="Current logo"><label>Choose an approved logo<input id="branchLogo" type="file" accept="image/jpeg,image/png,image/webp"></label>
   <label><input type="checkbox" id="defaultLogo"> Use original logo</label></div>${bar(btn('saveLayout', 'Save approved layout', 'check2-circle', true))}`,
      false,
    );
    const original = el('calendarSheet').querySelector('.sheet-logo').src;
    let logo = b.logo || '';
    el('logoSample').src = logo || original;
    el('defaultLogo').onchange = (e) =>
      (el('logoSample').src = e.target.checked ? original : logo || original);
    el('branchLogo').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      el('saveLayout').disabled = true;
      try {
        logo = await logoData(file);
        el('logoSample').src = logo;
        el('defaultLogo').checked = false;
        fail('');
      } catch (err) {
        fail(err.message);
      } finally {
        if (el('saveLayout')) el('saveLayout').disabled = false;
      }
    };
    on('saveLayout', () => {
      if (
        settings({
          layout: {
            name: value('branchName'),
            contact: value('branchContact'),
            logo: el('defaultLogo').checked ? '' : logo,
          },
        })
      ) {
        close();
        el('communityBtn').click();
      }
    });
  };
  api.brandSheet = (sheet) => {
    const { name, contact, logo } = brand();
    if (logo?.startsWith('data:image/png;base64,')) sheet.querySelector('.sheet-logo').src = logo;
    if (name) {
      const label = document.createElement('strong');
      label.className = 'branchName';
      label.textContent = name;
      sheet.querySelector('.calendar-title-editor').prepend(label);
    }
    if (contact) {
      const label = document.createElement('div');
      label.className = 'branchContact';
      label.textContent = contact;
      sheet.querySelector('.stamp').append(label);
    }
  };
  api.tools.translations = () => {
    const copy=clean();
    if(api.translationsFor)copy.proofLeagues=api.translationsFor.leagues;
    const items = series(makeSchedule(copy, api.translationsFor?.filter||state.filter));
    view(
      'Print titles & Urdu',
      `<p>Use a short title for the grid. The agenda keeps the full title. Enter approved Urdu for each event to enable a bilingual export. A recurring event uses the same wording on every date.</p>
   ${bar('<label><input type="checkbox" id="missingOnly"> Missing Urdu only</label>', btn('approveText', 'Save approved text', 'check2', true))}
   <div class="translationRows">${items
     .map((it, i) => {
       const e = it.event;
       return `<div><b>${shortDate(it.occurrenceDate)} · ${esc(e.title)}</b>${field('grid' + i, 'Short grid title', e.info?.short, 'text', 'maxlength="110"')}${field('ur' + i, 'Urdu title', e.info?.urdu, 'text', 'lang="ur" dir="rtl" maxlength="180"')}</div>`;
     })
     .join('')}</div>`,
    );
    el('missingOnly').onchange = () =>
      document
        .querySelectorAll('.translationRows>div')
        .forEach((n, i) => (n.hidden = el('missingOnly').checked && !!value('ur' + i)));
    on('approveText', () => {
      if (!editable()) return;
      for (const [i, it] of items.entries()) {
        const short = value('grid' + i),
          urdu = value('ur' + i);
        if (short !== (it.event.info?.short || '') || urdu !== (it.event.info?.urdu || ''))
          eventInfo(it, { short, urdu });
      }
      api.save('approve-text');
      close();
      const done=api.translationsFor?.back;api.translationsFor=null;
      if(done)done();else el('communityBtn').click();
    });
  };
  const last = () => doc().settings.shared;
  api.edition = () => 'Buffalo-' + doc().month + '-r' + String((last()?.number || 0) + 1).padStart(2, '0');
  api.shared = async (options) => {
 if(doc().workingOn){alert('Approve the correction before marking it shared.');return false}
    const name = options.name||api.edition();
    if (
      !confirm(
        'Record ' +
          name +
          ' as shared? This saves the comparison copy and advances the revision. Nothing will be sent.',
      )
    )
      return false;
    await flushed();
    await waitForServer();
    doc().settings.shared = {
      number: (last()?.number || 0) + 1,
      name,
      at: new Date().toISOString(),
      filter: state.filter,
      rows: publicList(clean(), state.filter),
      ...options,
    };
    api.save('share-edition');
    api.resetHistory();
    await flushed();
    await waitForServer();
    return true;
  };
  api.differences = () => {
    const old = last();
    if (!old) {
      view(
        'Changes since sharing',
        '<p>No edition has been marked shared for this month. Download your file in Community copy and choose Mark shared once you have distributed it.</p>' +
          bar(btn('shareView', 'Community copy', 'file-earmark', true)),
        false,
      );
    } else {
      const copy=clean();if(old.proofLeagues)copy.proofLeagues=old.proofLeagues;
      const diff = changesSince(old.rows, publicList(copy, old.filter));
      const message = diff
        .map(({ kind, a, b }) => kind + ' — ' + [a, b].filter(Boolean).map(describe).join(' → '))
        .join('\n');
      view(
        'Changes since sharing',
        `<p>Compared with <b>${esc(old.name)}</b> · ${esc(old.filter)} · ${esc(new Date(old.at).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }))} Eastern</p>
     ${diff.map(({ kind, a, b }) => line(`<strong>${kind}</strong>${a ? '<small>Previous · ' + esc(describe(a)) + '</small>' : ''}${b ? '<small>Now · ' + esc(describe(b)) + '</small>' : ''}`)).join('') || '<p class="studioEmpty">No public event changes since this edition.</p>'}
     ${message ? '<label>Correction note · Review before copying<textarea rows="6" id="correction">' + esc('Update to ' + doc().title + '\n' + message) + '</textarea></label>' : ''}
     ${bar(message ? btn('copyCorrection', 'Copy note', 'clipboard') : '', btn('shareView', 'Community copy', 'file-earmark', true))}`,
      );
      if (message)
        on('copyCorrection', async () => {
          if (await api.copy(value('correction'))) el('copyCorrection').textContent = 'Copied';
          else {
            el('correction').select();
            fail('Press Ctrl+C to copy the selected note.');
          }
        });
    }
    on('shareView', () => {
      close();
      el('communityBtn').click();
    });
  };
  on('changesBtn', api.differences);
  bindProof(state, api, clean);
}

function bindProof(state, api, clean) {
  const dock = el('proofDock'),
    button = el('proofBtn');
  let other,
    delay,
    serial = 0,
    zoom = 100,
    lastURL;
  const opened = () => other && !other.closed,
    showing = () => opened() || !dock.hidden;
  const limit = (n) => Math.min(300, Math.max(60, n));
  const adjust = (by) => {
    zoom = limit(zoom + by);
    el('dockImage').style.width = zoom + '%';
    el('liveLabel').textContent = zoom + '%';
  };
  el('zoomMore').onclick = () => adjust(20);
  el('zoomLess').onclick = () => adjust(-20);
  function refresh() {
    clearTimeout(delay);
    const token = ++serial;
    if (!showing()) return;
    el('liveNote').textContent = 'Updating proof…';
    delay = setTimeout(async () => {
      if (token !== serial || !showing()) return;
      try {
        const { blob, rects, clipped } = await captureSheet(api.snapshot(clean()), 1.5);
        if (token !== serial || !showing()) return;
        if (lastURL) URL.revokeObjectURL(lastURL);
        lastURL = URL.createObjectURL(blob);
        el('liveImage').src = lastURL;
        const day = state.lastChanged,
          rect = day?.startsWith(state.doc.month) ? rects[day] : null;
        el('changedDate').hidden = !rect;
        if (rect) Object.assign(el('changedDate').style, rect);
        const note =
          (rect ? 'Last edit · ' + shortDate(day) + '   /   ' : '') +
          (clipped.length
            ? 'Check fit · ' + clipped.map(shortDate).join(', ')
            : 'Public events · Eastern time');
        el('liveNote').textContent = note;
        if (opened()) {
          const w = other.document;
          w.title = state.doc.title + ' · Proof';
          w.querySelector('img').src = lastURL;
          w.querySelector('span').textContent = note;
        }
      } catch (err) {
        if (token !== serial) return;
        el('liveNote').textContent = 'Proof unavailable. Reopen to retry.';
        if (opened()) other.document.querySelector('span').textContent = el('liveNote').textContent;
      }
    }, 240);
  }
  function resize() {
    const scale = Math.min(1, Math.max(0.48, (innerWidth * 0.55 - 40) / 1100));
    document.body.style.setProperty('--splitScale', scale);
  }
  function toggle() {
    dock.hidden = !dock.hidden;
    document.body.classList.toggle('proofSplit', !dock.hidden);
    button.setAttribute('aria-pressed', String(!dock.hidden));
    resize();
    adjust(0);
    refresh();
  }
  button.onclick = el('closeProof').onclick = toggle;
  window.addEventListener('resize', resize);
  el('floatProof').onclick = el('proofWindow').onclick = () => {
    if (opened()) {
      other.focus();
      return;
    }
    other = window.open('', '_blank', 'popup,width=1150,height=850');
    if (!other) {
      alert('Allow a pop-up for this site to open the read-only proof.');
      return;
    }
    const w = other.document;
    other.opener = null;
    w.title = 'Community proof';
    w.body.innerHTML = `<style>body{margin:0;background:#e3eae9;font:14px system-ui;color:#183748}header{display:flex;background:#fff;align-items:center;gap:12px;padding:12px 22px;position:sticky;top:0;box-shadow:0 2px 8px #1837481a}span{margin-right:auto}button{font:inherit;border:1px solid #b7c6c7;background:white;border-radius:6px;padding:6px 12px;cursor:pointer}img{display:block;width:100%;margin:12px auto}</style><header><b>Community proof · Read only</b><span>Preparing…</span><button>−</button><button>100%</button><button>+</button></header><img alt="Community calendar proof">`;
    let scale = 100;
    const controls = w.querySelectorAll('button');
    controls.forEach(
      (b, i) =>
        (b.onclick = () => {
          scale = i === 1 ? 100 : limit(scale + 20 * (i - 1));
          w.querySelector('img').style.width = scale + '%';
          controls[1].textContent = scale + '%';
        }),
    );
    refresh();
  };
  const dismiss = () => {
    if (opened()) other.close();
    if (!dock.hidden) toggle();
    if (lastURL) URL.revokeObjectURL(lastURL);
  };
  window.addEventListener('pagehide', dismiss);
  if (el('accessGate'))
    new MutationObserver(() => {
      if (el('accessGate').open) dismiss();
    }).observe(el('accessGate'), { attributes: true, attributeFilter: ['open'] });
  api.proofChanged = refresh;
}
