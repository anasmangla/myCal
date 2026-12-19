// Files are already compressed. Store each entry unchanged in a standard ZIP.
const table = Array.from({ length: 256 }, (_, c) => {
  for (let i = 0; i < 8; i++) c = (c & 1 ? 0xedb88320 : 0) ^ (c >>> 1);
  return c >>> 0;
});
function crc(data) {
  let c = 0xffffffff;
  for (const b of data) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export async function bundle(files) {
  const dir = [],
    blocks = [],
    names = new Set(),
    encoder = new TextEncoder();
  let offset = 0,
    dirSize = 0;
  for (const { name, blob } of files) {
    if (names.has(name) || /[\\/]/.test(name)) throw Error('Choose different audiences for each copy.');
    names.add(name);
    const bytes = new Uint8Array(await blob.arrayBuffer()),
      filename = encoder.encode(name);
    const size = bytes.length,
      stamp = crc(bytes),
      header = new Uint8Array(30 + filename.length);
    const put = (arr, i, n, len = 2) => {
      const v = new DataView(arr.buffer);
      if (len === 4) v.setUint32(i, n, true);
      else v.setUint16(i, n, true);
    };
    put(header, 0, 0x04034b50, 4);
    put(header, 4, 20);
    put(header, 6, 2048);
    put(header, 12, 33);
    put(header, 14, stamp, 4);
    put(header, 18, size, 4);
    put(header, 22, size, 4);
    put(header, 26, filename.length);
    header.set(filename, 30);
    const entry = new Uint8Array(46 + filename.length);
    put(entry, 0, 0x02014b50, 4);
    put(entry, 4, 20);
    entry.set(header.slice(4, 30), 6);
    put(entry, 42, offset, 4);
    entry.set(filename, 46);
    blocks.push(header, bytes);
    dir.push(entry);
    offset += header.length + size;
    dirSize += entry.length;
  }
  const end = new Uint8Array(22),
    v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, dirSize, true);
  v.setUint32(16, offset, true);
  return new Blob([...blocks, ...dir, end], { type: 'application/zip' });
}
