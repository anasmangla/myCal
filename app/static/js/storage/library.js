import { hosted, request } from './cloud.js';
const CHUNK = 1572864;
async function localFiles(month, write) {
  return new Promise((ok, fail) => {
    const db = indexedDB.open('myCal-publication-files', 1);
    db.onupgradeneeded = () => db.result.createObjectStore('files', { keyPath: 'id' });
    db.onerror = () => fail(db.error);
    db.onsuccess = () => {
      const tx = db.result.transaction('files', write ? 'readwrite' : 'readonly'),
        store = tx.objectStore('files');
      const job = write ? store.put(write) : store.getAll();
      tx.oncomplete = () => {
        db.result.close();
        ok(
          write
            ? write
            : job.result.filter((f) => f.month === month).sort((a, b) => b.created.localeCompare(a.created)),
        );
      };
      tx.onabort = () => fail(tx.error);
    };
  });
}
export async function storeFile(month, blob, detail) {
  const meta = {
    ...detail,
    id: crypto.randomUUID(),
    created: new Date().toISOString(),
    size: blob.size,
    month,
  };
  if (!hosted) {
    await localFiles(month, { ...meta, blob });
    return meta;
  }
  if (blob.size > 67108864)
    throw Error('The package exceeds the 64 MB archive limit. Export fewer copies at a time.');
  for (let offset = 0; offset < blob.size; offset += CHUNK) {
    const bytes = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.split(',')[1]);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob.slice(offset, offset + CHUNK));
    });
    await request('fileStore', { month, fileId: meta.id, offset, bytes, meta });
  }
  return meta;
}
export async function catalog(month) {
  if (hosted) return (await request('fileList', { month })).files;
  return localFiles(month);
}
export async function readFile(month, item) {
  if (!hosted) return item.blob;
  const blocks = [];
  for (let offset = 0; offset < item.size; offset += CHUNK) {
    const { bytes } = await request('fileRead', { month, fileId: item.id, offset });
    blocks.push(Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)));
  }
  const type = item.file.endsWith('.pdf')
    ? 'application/pdf'
    : item.file.endsWith('.png')
      ? 'image/png'
      : 'application/zip';
  const blob = new Blob(blocks, { type });
  if (blob.size !== item.size) throw Error('Incomplete file. Try again.');
  return blob;
}
