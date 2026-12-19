// A three-way comparison keeps unrelated edits from both computers.
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const object = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const names = {
  startDate: 'Start date',
  endDate: 'End date',
  startTime: 'Start time',
  endTime: 'End time',
  location: 'Venue',
  info: 'Planning',
  source: 'Source',
  title: 'Title',
  notes: 'Notes',
  visibility: 'Visibility',
};
export function reconcile(base, local, remote, choices = [], list = []) {
  function field(path, a, b, c) {
    if (equal(b, c)) return b;
    if (equal(b, a)) return c;
    if (equal(c, a)) return b;
    if (path.endsWith('updatedAt') || path.endsWith('docId')) return c;
    if (object(b) && object(c) && (object(a) || a === undefined)) {
      const result = {};
      for (const k of new Set([...Object.keys(b), ...Object.keys(c)])) {
        if (['__proto__', 'prototype', 'constructor'].includes(k)) continue;
        const v = field(path + ' / ' + (names[k] || k), a?.[k], b[k], c[k]);
        if (v !== undefined) result[k] = v;
      }
      return result;
    }
    if (path.endsWith('/ events') && Array.isArray(b) && Array.isArray(c)) {
      const [old, mine, theirs] = [a || [], b, c].map((arr) => new Map(arr.map((e) => [e.id, e])));
      return [...new Set([...theirs.keys(), ...mine.keys()])]
        .map((k) =>
          field('Event · ' + (mine.get(k) || theirs.get(k)).title, old.get(k), mine.get(k), theirs.get(k)),
        )
        .filter(Boolean);
    }
    const index = list.push({ path, mine: b, server: c }) - 1;
    return choices[index] === 'mine' ? b : c;
  }
  return { doc: field('Month', base, local, remote), list };
}
export function comparison(dialog, base, local, remote, apply) {
  const { list } = reconcile(base, local, remote);
  const root = dialog.querySelector('#mergeFields');
  root.replaceChildren();
  const make = (tag, txt) => {
    const n = document.createElement(tag);
    n.textContent = txt;
    return n;
  };
  const format = (x) =>
    x === undefined
      ? 'Removed'
      : x === ''
        ? 'Blank'
        : typeof x === 'string' && x.startsWith('data:')
          ? 'Image'
          : typeof x === 'object'
            ? JSON.stringify(x).slice(0, 450)
            : String(x);
  const summary = make(
    'p',
    list.length
      ? 'Choose a value for each conflicting field. Other edits from both computers are kept.'
      : 'The changes do not overlap. You can keep both sets of edits.',
  );
  root.append(summary);
  const header = make('div', '');
  header.className = 'mergeRow';
  for (const text of ['Field', 'This computer', 'Bluehost']) header.append(make('b', text));
  root.append(header);
  list.forEach(({ path, mine, server }, i) => {
    const div = make('div', '');
    div.className = 'mergeRow';
    div.append(make('b', path));
    for (const [id, v] of [
      ['mine', mine],
      ['server', server],
    ]) {
      const label = make('label', format(v)),
        input = make('input', '');
      input.type = 'radio';
      input.name = 'merge' + i;
      input.value = id;
      input.checked = id === 'server';
      label.prepend(input);
      div.append(label);
    }
    root.append(div);
  });
  const btn = make('button', 'Save reconciled month');
  btn.id = 'applyReconcile';
  btn.className = 'primary';
  btn.onclick = async () => {
    const choices = [...root.querySelectorAll(':checked')].map((n) => n.value);
    const { doc } = reconcile(base, local, remote, choices);
    if (
      doc.events.some(
        (e) =>
          e.startDate > e.endDate ||
          (e.startDate === e.endDate && e.endTime && (!e.startTime || e.startTime >= e.endTime)),
      )
    ) {
      summary.textContent = 'Check that all end dates and times follow their start.';
      return;
    }
    btn.disabled = true;
    try {
      await apply(doc);
    } catch (e) {
      summary.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };
  root.append(btn);
}
