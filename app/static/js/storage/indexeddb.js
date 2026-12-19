import { hosted, cloudMonths, cloudHistory, stageCloud } from './cloud.js';
import { createDocumentForView } from '../models/document-model.js';
import { DB_NAME, DB_VERSION, STORES, MAX_AUTOSAVES } from '../core/constants.js';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.DOCUMENTS))
        db.createObjectStore(STORES.DOCUMENTS, { keyPath: 'docId' });
      if (!db.objectStoreNames.contains(STORES.ATTACHMENTS))
        db.createObjectStore(STORES.ATTACHMENTS, { keyPath: 'key' });
      if (!db.objectStoreNames.contains(STORES.AUTOSAVES))
        db.createObjectStore(STORES.AUTOSAVES, { keyPath: 'id', autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function put(storeName, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
  });
}

async function get(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function remove(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAll(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export const saveDocument = (doc) => put(STORES.DOCUMENTS, doc);
export const getDocument = (docId) => get(STORES.DOCUMENTS, docId);
export const putAttachment = (key, dataUrl) =>
  hosted ? Promise.resolve() : put(STORES.ATTACHMENTS, { key, dataUrl });
export const getAttachment = async (key) => (await get(STORES.ATTACHMENTS, key))?.dataUrl || null;
export const deleteAttachment = (key) => (hosted ? Promise.resolve() : remove(STORES.ATTACHMENTS, key));

export function newestByMonth(docs) {
  const map = new Map();
  for (const doc of docs) {
    const current = map.get(doc.month);
    if (!current || doc.updatedAt >= current.updatedAt) map.set(doc.month, doc);
  }
  return map;
}

export async function currentMonths() {
  if (hosted) return cloudMonths();
  return originalMonths();
}
export async function originalMonths() {
  return newestByMonth(await getAll(STORES.DOCUMENTS));
}

export async function historyFor(month) {
  if (hosted) return cloudHistory(month);
  const snapshots = (await getAll(STORES.AUTOSAVES)).filter((r) => r.snapshot?.month === month);
  for (const doc of await getAll(STORES.DOCUMENTS)) {
    if (doc.month !== month || snapshots.some((r) => r.docId === doc.docId && r.updatedAt === doc.updatedAt))
      continue;
    snapshots.push({ docId: doc.docId, updatedAt: doc.updatedAt, reason: 'saved copy', snapshot: doc });
  }
  return snapshots.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function monthsOf(event) {
  const months = [];
  const date = new Date(event.startDate + 'T00:00Z');
  while (date.toISOString().slice(0, 7) <= event.endDate.slice(0, 7)) {
    months.push(date.toISOString().slice(0, 7));
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + 1);
  }
  return months;
}

// A full backup already includes each month's copy of shared events.
export async function importMonths(months) {
  const saved = await currentMonths();
  if (months.some((d) => saved.get(d.month)?.settings.approved))
    throw Error('Unlock the affected months first.');
  if (hosted)
    return stageCloud(
      months.map((d) => ({ ...d, docId: crypto.randomUUID(), updatedAt: new Date().toISOString() })),
      'restore backup',
    );
  const db = await openDb();
  const updatedAt = new Date().toISOString();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.DOCUMENTS, STORES.AUTOSAVES], 'readwrite');
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Import failed'));
    };
    try {
      for (const doc of months) {
        const snapshot = { ...doc, docId: crypto.randomUUID(), updatedAt };
        tx.objectStore(STORES.DOCUMENTS).put(snapshot);
        tx.objectStore(STORES.AUTOSAVES).add({
          docId: snapshot.docId,
          month: doc.month,
          updatedAt,
          reason: 'all-month import',
          snapshot,
        });
      }
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

export function projections(doc, latest) {
  const previous = latest.get(doc.month);
  if (doc.workingOn) {
    if (!previous?.settings.approved) throw Error('The original is no longer approved.');
    return new Map([[doc.month, { ...previous, updatedAt: doc.updatedAt, correction: doc }]]);
  }
  const promoting = previous?.correction && doc.settings.approved && !doc.correction;
  const changed = new Map([[doc.month, doc]]);
  const before = new Map((previous?.events || []).map((e) => [e.id, e]));
  const after = new Map(doc.events.map((e) => [e.id, e]));
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id),
      next = after.get(id);
    if (JSON.stringify(old) === JSON.stringify(next)) continue;
    // The original Buffalo break is a pair of intentionally clipped local records.
    const oldMonths = old && old.startDate.slice(0, 7) !== old.endDate.slice(0, 7) ? monthsOf(old) : [];
    const newMonths =
      next && (oldMonths.length || next.info?.split14 || next.startDate.slice(0, 7) !== next.endDate.slice(0, 7))
        ? monthsOf(next)
        : [];
    for (const key of new Set([...oldMonths, ...newMonths])) {
      if (key === doc.month) continue;
      const [year, month] = key.split('-').map(Number);
      const target =
        changed.get(key) ||
        latest.get(key) ||
        createDocumentForView({ year, month, docId: crypto.randomUUID() });
      if (promoting && target.settings.approved) {
        const other = target.correction || {
          ...target,
          settings: { ...target.settings, approved: false },
          workingOn: true,
        };
        const orig = target.events.find((x) => x.id === id),
          pending = other.events.find((x) => x.id === id);
        if (JSON.stringify(orig) === JSON.stringify(newMonths.includes(key) ? next : undefined)) continue;
        if (
          JSON.stringify(orig) !== JSON.stringify(pending) &&
          JSON.stringify(pending) !== JSON.stringify(next)
        )
          throw Error('Review the conflicting draft for ' + key + ' first.');
        const events = other.events.filter((e) => e.id !== id);
        if (newMonths.includes(key)) events.push(next);
        changed.set(key, {
          ...target,
          updatedAt: doc.updatedAt,
          correction: { ...other, events, updatedAt: doc.updatedAt },
        });
        continue;
      }
      target.events = target.events.filter((e) => e.id !== id);
      if (newMonths.includes(key)) target.events.push(next);
      target.updatedAt = doc.updatedAt;
      changed.set(key, target);
    }
  }
  for (const [k] of changed)
    if (!promoting && k !== doc.month && latest.get(k)?.settings.approved)
      throw Error('Unlock ' + k + ' before changing the range.');
  return changed;
}
// Commit all projections of a range and their recovery points together.
export async function commitMonth(doc, reason) {
  if (hosted)
    return stageCloud(projections(doc, cloudMonths()).values(), doc.workingOn ? 'save-correction' : reason);
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.DOCUMENTS, STORES.AUTOSAVES], 'readwrite');
    const docs = tx.objectStore(STORES.DOCUMENTS);
    const history = tx.objectStore(STORES.AUTOSAVES);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Storage unavailable'));
    };
    const request = docs.getAll();
    request.onsuccess = () => {
      const latest = newestByMonth(request.result);
      const changed = projections(doc, latest);
      for (const item of changed.values()) {
        docs.put(item);
        history.add({
          docId: item.docId,
          month: item.month,
          reason,
          updatedAt: item.updatedAt,
          snapshot: item,
        });
      }
      const records = history.getAll();
      records.onsuccess = () => {
        const counts = new Map();
        for (const r of records.result.reverse()) {
          const key = r.snapshot.month;
          counts.set(key, (counts.get(key) || 0) + 1);
          if (counts.get(key) > MAX_AUTOSAVES) history.delete(r.id);
        }
      };
    };
  });
}
