import { el, panel, close, esc } from './planner.js';
import { flushed } from '../storage/persistence.js';
import { waitForServer } from '../storage/cloud.js';
import { currentMonths } from '../storage/indexeddb.js';
import { changesSince, publicList, describe } from '../features/planning.js';
export function corrections(state, api) {
  const btn = el('revisions'),
    approval = el('approvalBtn');
  api.revisionRefresh = () => {
    const d = state.doc;
    btn.hidden = !d.settings.approved && !d.workingOn;
    btn.textContent = d.workingOn
      ? '← Approved original'
      : d.correction
        ? 'Resume correction'
        : 'Create correction';
    if (d.workingOn) approval.textContent = 'Review correction';
    document.body.classList.toggle('correcting', !!d.workingOn);
  };
  const sync = async () => {
    await flushed();
    await waitForServer();
  };
  btn.onclick = async () => {
    const doc = state.doc;
    try {
      await sync();
      if (doc !== state.doc) return;
      if (doc.workingOn) return api.go(doc.month);
      const draft = structuredClone(doc.correction || doc);
      delete draft.correction;
      draft.workingOn = true;
      draft.settings.approved = false;
      draft.settings.shared = doc.settings.shared;
      state.doc = draft;
      api.resetHistory();
      api.applyAppearance();
      api.save('save-correction');
      api.resetHistory();
      api.notice('Correction draft · The approved original is still available.');
    } catch (err) {
      alert(err.message);
    }
  };
  api.promote = async () => {
    try {
      const draft = state.doc;
      await sync();
      const original = (await currentMonths()).get(draft.month);
      if (!draft.workingOn || !original?.correction || state.doc !== draft) return;
      const rows = (d) => publicList(api.publicCopy(d, false, false), 'All');
      const diff = changesSince(rows(original), rows(draft));
      panel(
        'Review correction · ' + draft.month,
        `<p>Review the community proof in Export. Promoting approves this draft and retains archived files. Affected approved months receive their own draft for review.</p><div id="correctionDiff"></div><p>${diff.length} schedule changes. Check artwork and notes in the proof.</p><div class="panelActions"><button id="proofRevision">View proof</button><button class="primary" id="promoteNow">Approve correction</button></div>`,
      );
      for (const change of diff) {
        const p = document.createElement('p');
        p.textContent = [change.a, change.b].filter(Boolean).map(describe).join(' → ');
        el('correctionDiff').append(p);
      }
      el('proofRevision').onclick = () => {
        close();
        api.exportDesk();
      };
      el('promoteNow').onclick = async () => {
        try {
          await sync();
          if (state.doc !== draft) return;
          const next = structuredClone(draft);
          delete next.workingOn;
          next.settings.frozenRules=api.rules14();next.settings.approved = true;
          state.doc = next;
          api.save('promote-correction');
          api.resetHistory();
          close();
          await sync();
          api.notice('Correction approved · Review affected months in Export.');
        } catch (err) {
          state.doc = draft;
          api.resetHistory();
          api.draw();
          alert(err.message);
        }
      };
    } catch (e) {
      alert(e.message);
    }
  };
}
