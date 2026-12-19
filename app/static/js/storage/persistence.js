import {hosted, noteCloud} from './cloud.js';
import { commitMonth } from './indexeddb.js';
import { saveMeta, getMeta } from './local-meta.js';

let writes = Promise.resolve();
let pending = 0;
let failure;
let retry;
function status(text, error = false) {
  const el = document.getElementById('lastSavedText');
  el.textContent = text;
  el.classList.toggle('failed', error);
  el.disabled = !error;
}
export function showSaved() {
  if (!pending && !failure) hosted?noteCloud():status('Saved on this device');
}
export function persistDocument(doc, reason = 'edit') {
  doc.updatedAt = new Date().toISOString();
  const snapshot = structuredClone(doc);
  pending++;
  status(hosted?'Saving to Bluehost…':'Saving on this device…');
  writes = writes
    .catch(() => {})
    .then(async () => {
      try {
        await commitMonth(snapshot, reason);
        if(!hosted)saveMeta({
          ...getMeta(),
          lastDocId: snapshot.docId,
          lastSavedAt: snapshot.updatedAt,
          migrationDone: true,
        });
        failure = null;
        return snapshot.updatedAt;
      } catch (err) {
        failure = err;
        retry = () => schedulePersist(doc, reason);
        status('Save failed · Retry', true);
        throw err;
      } finally {
        pending--;
        showSaved();
      }
    });
  return writes;
}
export function schedulePersist(doc, reason, onSaved) {
  persistDocument(doc, reason).then(onSaved).catch(console.error);
}
export async function flushed() {
  await writes;
  if (failure) throw failure;
}
document.getElementById('lastSavedText').addEventListener('click', () => retry?.());
window.addEventListener('beforeunload', (e) => {
  if (pending || failure) {
    e.preventDefault();
    e.returnValue = true;
  }
});
