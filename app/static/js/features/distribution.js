export const labels = { booklet:'Calendar booklet PDF',sheets:'Calendar image pages', png: 'PNG', pdf: 'PDF', tagged: 'Tagged PDF', weeks: 'Weekly images' };
export function parts(f) {
  return f.copies.flatMap((c) => {
    const format = c.settings?.format || 'pair';
    return (format==='paired16'?['booklet','sheets']:format === 'pair' ? ['png', 'pdf'] : format === 'weeks' ? c.weeklyOnly?['weeks']:['png', 'weeks'] : [format]).map(
      (kind) => ({ kind, key: c.filter + '|' + kind, copy: c }),
    );
  });
}
export function ledgerFor(old, files) {
  if (old?.distribution) return { ...old.distribution };
  const out = {};
  for (const id of [...(old?.previousFiles || []), old?.fileId]) {
    const file = files.find((f) => f.id === id);
    if (!file) continue;
    for (const { key, copy, kind } of parts(file))
      out[key] = {
        filter: copy.filter,
        kind,
        day:
          id === old.fileId && old.at
            ? new Date(old.at).toLocaleDateString('sv-SE', { timeZone: 'America/New_York' })
            : 'Earlier release',
        fileId: id,
        name: file.name,
        revision: (out[key]?.revision || 0) + 1,
      };
  }
  return out;
}
export function updateLedger(current, file, chosen, day) {
  const changed = { ...current };
  for (const { key, copy, kind } of chosen)
    changed[key] = {
      filter: copy.filter,
      kind,
      day,
      fileId: file.id,
      name: file.name,
      revision: (current[key]?.revision || 0) + (current[key]?.fileId === file.id ? 0 : 1),
    };
  return changed;
}
