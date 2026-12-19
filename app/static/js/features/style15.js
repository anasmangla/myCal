export const special15 = ['diamonds', 'circles', 'squares'];
export function extras(p) {
  const edge = p.coHost?.trim() || '';
  return {
    coHost: edge,
    ...(/^#[0-9a-f]{6}$/i.test(p.patternColor)?{patternColor:p.patternColor}:{}),
    edgeColor: edge ? p.edgeColor || '#dbad4e' : '',
    spacing: +p.spacing || 12,
    inkPattern: p.inkPattern || '',
  };
}
export function styleKey(p) {
  return JSON.stringify([
    p.color?.toLowerCase(),
    p.pattern || 'solid',
    p.treatment || 'solid',
    p.place || 'whole',
    +p.size || 12,
    +p.strength || 18,
    +p.clearance || 0,
    extras(p),
  ]);
}
export function overlaps15(rows) {
  const graph = new Map();
  for (const day of Object.values(rows)) {
    const keys = new Set(day.map((it) => it.seriesKey));
    if (keys.size < 2) continue;
    for (const k of keys) {
      if (!graph.has(k)) graph.set(k, new Set());
      for (const j of keys) if (k !== j) graph.get(k).add(j);
    }
  }
  return graph;
}
export function suggestions15(graph, original, locked, choices) {
  const used = new Map([...original].filter(([k]) => locked.has(k)));
  const sorted = [...graph].sort((a, b) => b[1].size - a[1].size);
  for (const [k, neighbors] of sorted) {
    if (locked.has(k)) continue;
    const taken = [...neighbors].map((key) => used.get(key)).filter(Boolean),
      old = original.get(k);
    const score = (p) =>
      taken.reduce(
        (n, o) =>
          n +
          (p.color === o.color ? 5 : 0) +
          (p.pattern === o.pattern ? 2 : 0) +
          (p.color === o.color && p.pattern === o.pattern ? 100 : 0),
        0,
      );
    const best = [...choices].sort((a, b) => score(a) - score(b))[0];
    used.set(k, { ...best, name: old.name || best.name, ...extras(old) });
  }
  return used;
}
