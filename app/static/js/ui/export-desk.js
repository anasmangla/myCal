import {bindLayouts} from './layout15.js';
import { readPreference, savePreference } from '../storage/cloud.js';
import { bindDelivery } from './delivery14.js';
import { chooseNote } from './proof14.js';
import { bindPress, chooseBreak, weeklyFiles } from './press.js';
import { outputTools } from './output-tools.js';
import { verify, scaled, verifyFile } from './verification.js';
import { el, esc, panel, close } from './planner.js';
import { captureSheet, pdfFromImage, downloadBlob } from './community.js';
import { makeSchedule, shortDate } from '../features/schedule.js';
import { series, ordered } from '../features/planning.js';
import { prepareSports } from '../features/sports.js';
import { bundle } from '../features/package.js';
import { taggedEdition } from './tagged.js';
import { releaseSnapshot, changedRelease } from './files.js';
import { visibilityPopup } from './quality.js';
const set = (id, fn) => (el(id).onclick = fn);
const check = (id, label, active) =>
  `<label><input type="checkbox" id="${id}" ${active ? 'checked' : ''}> ${label}</label>`;
const control = (id, text, icon = '', main = false) =>
  `<button type="button" id="${id}" class="${main ? 'primary' : ''}">${icon ? '<i class="bi bi-' + icon + '"></i> ' : ''}${text}</button>`;
const option = (value, text, sel) =>
  `<option value="${esc(value)}" ${sel === value ? 'selected' : ''}>${esc(text)}</option>`;
const slug = (t) => t.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group';
const coords = (r) => `left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%`;
export function bindExport(state, api) {
  const { config, settings } = api.desk;
  api.exportDesk = (saved = {}, position = {}) => {
    api.leaveChecks?.();
    const month = state.doc.month,
      stem = api.edition(),
      detailKey = 'delivery14-' + month + (state.doc.workingOn ? '-draft' : ''),
      detail = JSON.parse(readPreference(detailKey, '{}') || '{}'),
      opts = {
        filter: state.filter,
        leagues: ['nhl', 'nfl'].filter((k) => el(k + 'Toggle').checked),
        gray: false,
        images: false,
        gameLook: state.doc.settings.gameLook || 'full',
        bilingual: false,
        format: 'pair',
        limit: 7,
        paper: 'Letter',
        margin: 4,
        heights: [],
        batch: [],
        ...saved,
        notes14: saved.notes14 ?? detail.notes14 ?? {},
        omitWeeks14: saved.omitWeeks14 ?? detail.omitWeeks14 ?? {},
      };
    const audiences = [...el('audienceFilter').options].map((o) => ({ key: o.value, name: o.textContent }));
    const presets = config.presets || [];
    let zoom = position.zoom || 1,
      serial = 0,
      url,
      proof,
      exported,
      approved = [],
      pending = false;
    const dialog = panel(
      'Community copy',
      `<div class="releaseDesk" id="releaseDesk">
      <div class="proofColumn">
        <div class="proofHead"><strong>${esc(state.doc.title)}</strong><div>${control('checkAudience', 'Who sees what?', 'people')}${control('zoomCopy', 'Enlarge', 'zoom-in')}</div></div>
        <div id="proofScroll"><div id="pageSurface"><img hidden alt="Community calendar preview" id="outgoingImage"><div id="clickZones"></div></div></div>
        <div id="proofMetrics"></div><div id="exportIssue" hidden role="alert"></div>
        <div id="fileStatus" role="status">Preparing the community copy…</div>
      </div>
      <div class="releaseSettings">
       <div class="editionHead"><b>${esc(stem)}</b>${control('openFiles', 'Files', 'archive')}</div>
       <div class="tools14"><button id="proofBack15" title="Previous place">←</button><button id="proofNext15" title="Next place">→</button><small>Public events · Eastern time</small></div>
       <div id="previousWarning" hidden></div>
       <div class="presetLine"><select id="presetPick" aria-label="Export preset"><option value="">Choose a preset…</option>${presets.map((p, i) => option(i, p.name)).join('')}</select>${control('savePreset', 'Save', 'bookmark-plus')}</div>
       <label>Audience<select id="proofAudience">${audiences.map((a) => option(a.key, a.name, opts.filter)).join('')}</select></label>
       <label>Game detail<select id="gameLook14">${option('full', 'Team names and logos', opts.gameLook) + option('compact', 'Abbreviations and small logos', opts.gameLook) + option('quiet', 'Quiet text', opts.gameLook)}</select></label>
       <div class="proofChecks">${check('copyNhl', 'Sabres', opts.leagues.includes('nhl'))}${check('copyNfl', 'Bills', opts.leagues.includes('nfl'))}${check('gameMarks13', 'Team logos', opts.gameMarks !== false)}${check('bilingual', 'English + Urdu', opts.bilingual)}${check('mono', 'Grayscale', opts.gray)}${check('copyImages', 'Public images', opts.images)}</div>
       <div class="proofOptions">${control('printLabels', 'Print titles & Urdu')}${control('printCopy', 'Print options')}</div>
       <div class="proofTools">${control('layout15','Page layout & itineraries','layout-split')+control('caption15','Caption','chat-left-text')+control('proofWeeks15','Check weeks','calendar-check')}</div>
       <details id="monthly14"><summary>Monthly delivery &amp; review</summary><div class="proofTools">
       ${check('noteMode14', 'Click a printed detail to move it to a note', false)}
       ${control('clearNotes14', 'Restore all notes to grid') + control('compare14', 'Letter vs. A4', 'layout-split') + control('proofread14', 'Check printed words', 'spellcheck') + control('weeks14', 'Review weekly images', 'images') + control('queue14', 'Delivery checklist & changes', 'list-check')}</div></details>
       <details id="press13"><summary>Print style, links &amp; sharing size</summary><div class="proofTools">
       ${check('ink13', 'Black ink PDF · keep PNG colors', opts.lowInk)}${check('wrapMode', 'Click a title on the proof to set a line break', false)}
       ${control('size13', 'Preview PNG or PDF at size', 'zoom-in')}${control('maps13', 'Approve public maps', 'geo-alt')}<small id="mapsSummary"></small></div></details>
       <details id="advancedOutput"><summary>Proof tools &amp; corrections</summary>
       <div class="proofTools">
       <label>PNG size target<select id="capPNG">${[
         [0, 'Full size'],
         [1, '1 MB'],
         [2, '2 MB'],
         [4, '4 MB'],
       ]
         .map(([k, v]) => option(k, v, opts.cap || 0))
         .join('')}</select></label>
       ${check('keyCorner', 'Use empty corner for key', opts.corner)}
       <small id="keyPosition"></small>
       ${control('fitKey', 'Fit long titles', 'arrows-collapse')}${control('verifyReport', 'Verify entries & key', 'check2-square')}
       <label>Compare against shared<select id="baseFormat13"><option value="">Most recent for audience</option><option value="png">PNG</option><option value="pdf">PDF</option><option value="tagged">Tagged PDF</option></select></label>${control('omissions13', 'Review missing dates', 'calendar-x')}
       ${control('comparePages', 'Compare shared page', 'layout-split')}${control('changeCard', 'Correction image', 'card-image')}
       ${control('relatedMonths', 'Check linked months', 'calendar-range')}</div></details>
       <details id="paperOptions"><summary>Paper, margins &amp; week heights</summary>
       <div class="paperFields"><label>Paper<select id="paperChoice">${['Letter', 'A4'].map((v) => option(v, v, opts.paper)).join('')}</select></label>
       <label>Safe mm<input type="number" min="0" max="25" id="marginInput" value="${opts.margin}"></label>
       <label>Min pt<input id="minInput" type="number" step=".5" min="4" max="20" value="${opts.limit}"></label></div>
       <small>Drag a line between weeks. Orange highlights show text below your limit or items inside the safe margin. Guides stay off the file.</small>
       ${control('resetWeeks', 'Reset week heights', 'arrow-counterclockwise')}</details>
       <details id="audienceCopies"><summary>Additional audience copies</summary>
        <small>Review and approve each copy before downloading one ZIP.</small>
        <div id="batchChoices">${audiences
          .filter((a) => a.key !== opts.filter)
          .map(
            (a) =>
              `<label><input type="checkbox" value="${esc(a.key)}" ${opts.batch.includes(a.key) ? 'checked' : ''}> ${esc(a.name)}</label>`,
          )
          .join('')}</div>
        </details>
        <label>Package format<select id="proofFormat">${[
          ['pair', 'PDF + PNG'],
          ['weeks', 'Month + weekly PNGs · ZIP'],
          ['pdf', 'PDF'],
          ['png', 'PNG'],
          ['tagged', 'Tagged PDF'],
        ]
          .map(([k, v]) => option(k, v, opts.format))
          .join('')}</select></label>
        <div id="batchBar"></div>
        <div id="fileNames"></div>
        <div id="releaseActions">
          ${control('downloadSet', 'Download PDF + PNG', 'file-earmark-zip', true)}
          <div class="singleFiles">${control('downloadPDF', 'Download PDF')}${control('downloadPNG', 'Download PNG')}${control('taggedPDF', 'Tagged PDF')}${control('copyImage', 'Copy image', 'clipboard')}</div>
          <div class="editionHead">${control('editionDiff', 'Changes', 'file-diff')}${control('markShared', 'Mark shared', 'check2-circle')}</div>
        </div>
      </div>
     </div>`,
      true,
    );
    const root = el('releaseDesk'),
      img = el('outgoingImage'),
      surface = el('pageSurface'),
      viewport = el('proofScroll'),
      status = el('fileStatus'),
      warnings = el('exportIssue'),
      zones = el('clickZones'),
      rail = root.querySelector('.releaseSettings');
    el('communityBtn').ariaPressed = 'true';
    el('flowEdit').ariaPressed = 'false';
    const valid = () => root.isConnected && dialog.open && state.doc.month === month;
    const release = () => {
      if (url) URL.revokeObjectURL(url);
      url = null;
    };
    function dispose() {
      if (dialog.open && root.isConnected) return;
      serial++;
      release();
      dialog.removeEventListener('close', dispose);
      observer.disconnect();
      if (el('releaseDesk') && el('releaseDesk') !== root) return;
      el('communityBtn').ariaPressed = 'false';
      el('flowEdit').ariaPressed = String(!api.checkActive());
    }
    const observer = new MutationObserver(() => {
      if (!root.isConnected) dispose();
    });
    observer.observe(dialog, { childList: true });
    dialog.addEventListener('close', dispose);
    api.warnOld(month, el('previousWarning'));
    const names = () => [opts.filter, ...opts.batch.filter((a) => a !== opts.filter)];
    const copyName = (filter, i) => stem + (names().length > 1 ? '-' + (i + 1) + '-' + slug(filter) : '');
    const formats = (format) => (format === 'pair' ? ['pdf', 'png'] : [format]);
    const fileName = (name, format) => name + (format === 'tagged' ? '-tagged.pdf' : '.' + format);
    const hasBatch = () => names().length > 1;
    const editState = () => ({
      zoom,
      top: viewport.scrollTop,
      left: viewport.scrollLeft,
      paper: el('paperOptions').open,
    });
    const record=()=>{if(root.isConnected)api.rememberProof15(opts,editState())};
    const nav=()=>{for(const [i,id] of ['proofBack15','proofNext15'].entries()){const b=el(id);b.disabled=!api.trail15()[i];b.onclick=()=>api.jump15(i?1:-1)}};
    viewport.addEventListener('scroll',()=>{if(!pending&&valid())record()});
    function busy(value) {
      pending = value;
      for (const b of rail.querySelectorAll('button,select,input')) b.disabled = value;
      if(!value){record();nav()}el('zoomCopy').disabled = value;
      el('checkAudience').disabled = value;
      el('markShared').disabled = value || !exported;
      el('downloadSet').disabled = value || !proof || (hasBatch() && approved.length !== names().length);
      for (const id of ['downloadPDF', 'downloadPNG', 'taggedPDF', 'copyImage'])
        el(id).disabled = value || !proof;
      el('releaseActions').classList.toggle('multiAudience', hasBatch());
    }
    function read() {
      Object.assign(opts, {
        gameLook: el('gameLook14').value,
        gameMarks: el('gameMarks13').checked,
        lowInk: el('ink13').checked,
        cap: +el('capPNG').value,
        corner: el('keyCorner').checked,
        filter: el('proofAudience').value,
        leagues: ['nhl', 'nfl'].filter((k) => el(k === 'nhl' ? 'copyNhl' : 'copyNfl').checked),
        bilingual: el('bilingual').checked,
        gray: el('mono').checked,
        images: el('copyImages').checked,
        paper: el('paperChoice').value,
        limit: Math.max(4, Math.min(20, Number(el('minInput').value) || 7)),
        margin: Math.max(0, Math.min(25, Number(el('marginInput').value) || 0)),
        format: el('proofFormat').value,
        batch: [...el('batchChoices').querySelectorAll(':checked')]
          .map((c) => c.value)
          .filter((a) => a !== el('proofAudience').value),
      });
    }
    const change = () => {
      read();
      const value = JSON.stringify({ notes14: opts.notes14, omitWeeks14: opts.omitWeeks14 });
      if (value !== readPreference(detailKey, '{"notes14":{},"omitWeeks14":{}}'))
        savePreference(detailKey, value);
      approved = [];
      refresh();
    };
    function packageList() {
      const all = names(),
        count = all.length,
        done = approved.length;
      el('fileNames').innerHTML = all
        .map(
          (f, i) =>
            `<div>${i < done ? '✓ ' : ''}${esc(copyName(f, i))} · ${opts.format === 'pair' ? 'PDF + PNG' : opts.format.toUpperCase()}${approved[i] ? ' · ' + approved[i].count + ' events' : ''}</div>`,
        )
        .join('');
      el('batchBar').innerHTML =
        count === 1
          ? ''
          : `<strong>${done} of ${count} proofs approved</strong>${done < count ? control('approveProof', 'Approve ' + esc(all[done]) + (done + 1 < count ? ' &amp; next' : ''), 'check-lg') : control('startOver', 'Review copies again')}`;
      if (el('approveProof'))
        set('approveProof', () => {
          if (!proof || pending) return;
          approved.push(proof);
          if (approved.length < count) refresh();
          else {
            packageList();
            busy(false);
            status.textContent = 'All audience proofs approved for this download.';
          }
        });
      if (el('startOver'))
        set('startOver', () => {
          approved = [];
          refresh();
        });
      el('downloadSet').textContent = hasBatch()
        ? 'Download approved copies · ZIP'
        : opts.format === 'weeks'
          ? 'Download month + weeks · ZIP'
          : opts.format === 'pair'
            ? 'Download PDF + PNG · ZIP'
            : 'Download ' + (opts.format === 'tagged' ? 'tagged PDF' : opts.format.toUpperCase());
    }
    function scale() {
      surface.style.width = 100 * zoom + '%';
      el('zoomCopy').textContent = zoom > 1 ? 'Fit page' : 'Enlarge';
    }
    scale();
    el('paperOptions').open = !!position.paper;
    function annotate(result, copy, filter) {
      const rows = ordered(makeSchedule(copy, filter));
      zones.replaceChildren();
      const overlay = (kind, rect, tag = 'span') => {
        const node = document.createElement(tag);
        node.className = kind;
        node.style.cssText = coords(rect);
        zones.append(node);
        return node;
      };
      for (const r of result.targets) {
        const match = rows.find((it) => it.occurrenceKey === r.key);
        if (!match) continue;
        const b = overlay('proofHit' + (r.tiny ? ' tinyPrint' : ''), r, 'button');
        b.title = 'Edit ' + match.event.title;
        b.setAttribute('aria-label', b.title);
        b.onclick = () => {
          if (pending) return;
          if (el('noteMode14').checked) return chooseNote(match, r, opts, change);
          if (el('wrapMode').checked) return chooseBreak(match, opts, change);
          if (!api.editable()) return;
          record();const pos = editState(),
            live = ordered(makeSchedule({ ...state.doc, proofLeagues: opts.leagues }, filter)).find(
              (it) => it.occurrenceKey === r.key,
            );
          if (!live) return;
          close();
          api.afterDrawer = () => api.exportDesk(opts, pos);
          api.edit(live, 'all');
          el('extraFields').open = true;
          el('shortTitle').focus();
        };
      }
      const px = (opts.margin * 96) / 25.4,
        x = (100 * px) / (opts.paper === 'A4' ? 1123 : 1056),
        y = (100 * px) / (opts.paper === 'A4' ? 794 : 816);
      if (px) overlay('safeFrame', { x, y, w: 100 - 2 * x, h: 100 - 2 * y });
      for (const r of result.outside) overlay('outsidePrint', r);
      const weeks = result.weeks;
      for (let i = 1; i < weeks.length; i++) {
        const w = weeks[i],
          handle = overlay('weekHandle', { x: w.x, y: w.y, w: 100 - 2 * w.x, h: 1 }, 'button');
        handle.setAttribute('aria-label', 'Resize week ' + i);
        handle.title = 'Drag to resize · Arrow up or down to adjust';
        const changeHeight = (delta) => {
          const heights = weeks.map((w) => w.h);
          heights[i - 1] += delta;
          heights[i] -= delta;
          opts.heights = heights;
          approved = [];
          refresh();
        };
        const clamp = (dy) => Math.max(5 - weeks[i - 1].h, Math.min(weeks[i].h - 5, dy));
        handle.onkeydown = (e) => {
          if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
            e.preventDefault();
            changeHeight(clamp(e.key === 'ArrowUp' ? -1 : 1));
          }
        };
        handle.onpointerdown = (e) => {
          if (pending) return;
          e.preventDefault();
          handle.setPointerCapture(e.pointerId);
          const y = e.clientY,
            height = surface.clientHeight;
          handle.onpointermove = (ev) =>
            (handle.style.top = w.y + clamp((100 * (ev.clientY - y)) / height) + '%');
          handle.onpointerup = (ev) => {
            handle.onpointermove = null;
            changeHeight(clamp((100 * (ev.clientY - y)) / height));
          };
          handle.onpointercancel = () => {
            handle.style.top = w.y + '%';
            handle.onpointermove = null;
          };
        };
      }
    }

    async function refresh() {
      const token = ++serial;
      proof = null;
      exported = null;
      packageList();
      busy(true);
      release();
      warnings.hidden = true;
      img.hidden = true;
      zones.replaceChildren();
      const filter = names()[approved.length] || opts.filter;
      status.textContent = 'Preparing ' + filter + '…';
      try {
        await prepareSports(month, opts.leagues);
        if (!valid() || token !== serial) return;
        const copy = api.publicCopy(state.doc, false, opts.images);
        copy.gameLook = opts.gameLook;
        copy.compact = opts.compact;
        copy.proofLeagues = opts.leagues;
        copy.showUrdu = opts.bilingual;
        copy.proofPaper = opts.paper;
        const all = series(makeSchedule(copy, filter)),
          missing = all.filter((it) => !it.event.info?.urdu);
        if (opts.bilingual && missing.length) {
          warnings.textContent =
            'Missing approved Urdu for ' +
            missing.length +
            ' events · ' +
            missing
              .slice(0, 3)
              .map((it) => it.event.title)
              .join(' / ');
          warnings.hidden = false;
          status.textContent = 'Choose Print titles & Urdu to finish these translations.';
          return;
        }
        const snap = await releaseSnapshot(copy, filter, structuredClone(opts), api.layout());
        const result = await captureSheet(api.snapshot(copy, filter), 3, opts.gray, opts);
        if (!valid() || token !== serial) return;
        const pdfPage = opts.lowInk
          ? await captureSheet(api.snapshot(copy, filter), 3, opts.gray, { ...opts, inkPage: true })
          : result;
        if (!valid() || token !== serial) return;
        el('mapsSummary').textContent =
          'Venue links · ' +
          pdfPage.links.length +
          '   /   Custom breaks · ' +
          Object.keys(opts.wraps || {}).length;
        const resized = await scaled(result, opts.cap),
          issues = verify(copy, filter, result);
        if (!valid() || token !== serial) return;
        el('keyPosition').textContent = result.inventory.corner
          ? 'Key placed in empty dates.'
          : result.inventory.height
            ? 'Key below the calendar.'
            : 'No key on this page.';
        if (pdfPage !== result) issues.push(...verify(copy, filter, pdfPage));
        url = URL.createObjectURL(resized.blob);
        img.src = url;
        await img.decode();
        if (!valid() || token !== serial) return;
        img.hidden = false;
        proof = {
          filter,
          copy,
          count: all.length,
          snap,
          issues,
          result,
          pdfPage,
          full: pdfPage.blob,
          blob: resized.blob,
        };
        el('clearNotes14').textContent =
          'Restore notes to grid (' + Object.keys(opts.notes14 || {}).length + ')';
        el('weeks14').textContent =
          'Review weekly images' +
          (opts.omitWeeks14?.[filter]?.length ? ' · ' + opts.omitWeeks14[filter].length + ' excluded' : '');
        annotate(result, copy, filter);
        const notices = [...issues];
        if (resized.warning) notices.push(resized.warning);
        const crowded = [
          ...new Set([
            ...result.clipped,
            ...pdfPage.clipped,
            ...Object.keys(copy.cells).filter((k) => (copy.cells[k].plainText || '').length > 100),
          ]),
        ];
        if (crowded.length)
          notices.push(
            'Check fit · ' + crowded.map(shortDate).join(', ') + '. Shorten a title or resize that week.',
          );
        if (result.lowText.length)
          notices.push(
            'Below ' +
              opts.limit +
              ' pt · ' +
              result.lowText
                .slice(0, 3)
                .map((r) => r.label)
                .join(' / ') +
              '. Click a highlighted event to shorten it.',
          );
        if (result.outside.length)
          notices.push(
            'Inside printer margin · ' +
              result.outside
                .slice(0, 3)
                .map((r) => r.label)
                .join(' / '),
          );
        if (result.low.length) notices.push('Low contrast · ' + result.low.slice(0, 3).join(' / '));
        warnings.textContent = notices.join(' ');
        warnings.hidden = !notices.length;
        el('proofMetrics').textContent = [
          filter === 'All' ? 'All audiences' : filter,
          all.length + ' events',
          opts.paper + ' landscape',
          resized.summary,
          issues.length ? 'Review references' : 'Entries checked',
          result.min ? 'Smallest event text ' + result.min.toFixed(1) + ' pt' : '',
        ]
          .filter(Boolean)
          .join(' · ');
        status.textContent = 'Click an event to edit. Drag a week divider to adjust space.';
        viewport.scrollTo(position.left || 0, position.top || 0);
        position = {};
        if (approved.length) rail.scrollTop = rail.scrollHeight;
      } catch (e) {
        if (token === serial && valid()) {
          warnings.hidden = false;
          warnings.textContent = 'Could not prepare this proof. ' + e.message;
          status.textContent = 'Try another preset or disable images.';
        }
      } finally {
        if (token === serial && valid()) busy(false);
      }
    }
    async function save(format) {
      if (pending || !proof) return;
      if (state.doc.workingOn)
        return alert('Review and approve this correction before downloading the full calendar.');
      const copies = hasBatch() ? approved : [proof];
      if (copies.some((c) => c.issues.length))
        return alert('Review the entries before downloading. ' + copies.flatMap((c) => c.issues).join(' / '));
      if (copies.length !== names().length) return;
      busy(true);
      status.textContent = 'Preparing your files…';
      let blob, file;
      try {
        const files = [];
        for (const [i, c] of copies.entries()) {
          if (await changedRelease(state, api, { copies: [c.snap] })) {
            approved = [];
            alert('Calendar content changed. Please review the refreshed proof.');
            return refresh();
          }
          if (format === 'weeks') {
            status.textContent = 'Building weekly images for ' + c.filter + '…';
            files.push(
              { name: copyName(c.filter, i) + '.png', blob: c.blob },
              ...(await weeklyFiles(c, api, opts, copyName(c.filter, i))),
            );
            continue;
          }
          for (const kind of formats(format)) {
            const bytes =
              kind === 'png'
                ? c.blob
                : kind === 'tagged'
                  ? await taggedEdition(c.full, c.copy, c.filter, api.layout(), c.pdfPage.links)
                  : await pdfFromImage(c.full, opts.paper, c.pdfPage.links);
            await verifyFile(bytes, kind, kind === 'png' ? c.blob : c.full);
            files.push({ name: fileName(copyName(c.filter, i), kind), blob: bytes });
          }
        }
        if (!valid()) return;
        file = files.length === 1 ? files[0].name : stem + (hasBatch() ? '-audiences' : '') + '.zip';
        blob = files.length === 1 ? files[0].blob : await bundle(files);
        status.textContent = 'Saving to your private archive…';
        exported = await api.saveRelease(
          blob,
          file,
          copies.map((c) => ({ ...c.snap, settings: { ...c.snap.settings, format } })),
          stem,
        );
        status.textContent = file + ' saved to Files. Mark shared after you send it.';
        el('previousWarning').hidden = true;
      } catch (e) {
        if (!valid()) return;
        status.textContent = 'Could not complete export. ' + e.message;
        if (blob && file) {
          const local = document.createElement('button');
          local.textContent = 'Download without archiving';
          local.onclick = () => downloadBlob(blob, file);
          status.append(local);
        }
      } finally {
        if (valid()) busy(false);
      }
    }
    bindLayouts(state,api,opts,()=>proof,stem);
    bindDelivery(state, api, opts, () => proof, change, audiences);
    bindPress(state, api, opts, () => proof, change);
    outputTools(state, api, opts, () => proof, change);
    for (const id of [
      'gameLook14',
      'gameMarks13',
      'ink13',
      'capPNG',
      'keyCorner',
      'mono',
      'bilingual',
      'copyImages',
      'copyNhl',
      'copyNfl',
      'paperChoice',
      'minInput',
      'marginInput',
      'proofFormat',
      'batchChoices',
    ]) {
      el(id).onchange = change;
    }
    el('proofAudience').onchange = () => {
      read();
      api.exportDesk(opts, editState());
    };
    set('resetWeeks', () => {
      opts.heights = [];
      change();
    });
    set('downloadSet', () => save(opts.format));
    set('downloadPDF', () => save('pdf'));
    set('downloadPNG', () => save('png'));
    set('taggedPDF', () => save('tagged'));
    set('copyImage', async () => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': proof.blob })]);
        status.textContent = 'Community image copied.';
      } catch {
        status.textContent = 'Clipboard access unavailable. Download the PNG instead.';
      }
    });
    set('zoomCopy', () => {
      zoom = zoom === 1 ? 1.8 : 1;record();
      scale();
    });
    set('openFiles', api.openArchive);
    set('checkAudience', () => {
      const pos = editState();
      visibilityPopup({ ...state.doc, proofLeagues: opts.leagues }, proof?.filter || opts.filter, () =>
        api.exportDesk(opts, pos),
      );
    });
    set('editionDiff', api.differences);
    set('printLabels', () => {
      const pos = editState();
      api.translationsFor = {
        leagues: opts.leagues,
        filter: names()[approved.length] || opts.filter,
        back: () => api.exportDesk(opts, pos),
      };
      api.tools.translations();
      dialog.addEventListener(
        'close',
        () => {
          api.translationsFor = null;
        },
        { once: true },
      );
    });
    set('printCopy', () => {
      close();
      el('printBtn').click();
      if (opts.images) el('images')?.click();
    });
    el('presetPick').onchange = (e) => {
      if (e.target.value !== '') {
        const selected = e.target.value;
        api.exportDesk(structuredClone(presets[+selected].options));
        el('presetPick').value = selected;
      }
    };
    set('savePreset', () => {
      const name = prompt('Name this export preset. Use the same name to replace a preset.', 'Community')
        ?.trim()
        .slice(0, 60);
      if (!name) return;
      read();
      const options = {
        ...opts,
        notes14: undefined,
        omitWeeks14: undefined,
        wraps: undefined,
        approvedMaps: undefined,
        compact: undefined,
        heights: [],
      };
      const next = [{ name, options }, ...presets.filter((p) => p.name !== name)];
      if (settings({ presets: next })) {
        api.exportDesk(opts, editState());
        el('presetPick').value = '0';
      }
    });
    set('markShared', async () => {
      if (!exported) return;
      busy(true);
      try {
        if (await api.markFile(exported)) {
          close();
          api.notice('Shared edition recorded');
          return;
        }
      } catch (e) {
        status.textContent = e.message;
      } finally {
        if (valid()) busy(false);
      }
    });
    refresh();
  };
}
