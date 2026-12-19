import { fitBands } from './program-view.js';
export function navAreas(sheet) {
  const bounds = sheet.getBoundingClientRect();
  return [...sheet.querySelectorAll('.programBand,.observance13')].map((n) => {
    const r = n.getBoundingClientRect();
    return {
      key: n.dataset.series,
      x: (r.left - bounds.left) / bounds.width,
      y: (r.top - bounds.top) / bounds.height,
      w: r.width / bounds.width,
      h: r.height / bounds.height,
    };
  });
}
export function placeNotice(sheet, opts) {
  if (!opts.notice15) return '';
  const grid = sheet.querySelector('.month-grid'),
    cells = [...grid.querySelectorAll('.day-cell')],
    node = document.createElement('div');
  node.className = 'notice15';
  node.textContent = opts.notice15;
  const runs = [];
  let run;
  for (const [i, c] of cells.entries()) {
    if (i % 7 === 0) run = null;
    if (
      c.dataset.inMonth !== 'false' ||
      c.dataset.occupied ||
      c.querySelector('img,.cell-note-preview:not(:empty)')
    ) {
      run = null;
      continue;
    }
    if (!run) {
      run = { i, n: 0 };
      runs.push(run);
    }
    run.n++;
  }
  if (!opts.footer15) {
    grid.append(node);
    for (const { i, n } of runs.sort((a, b) => b.n - a.n)) {
      const row = 1 + Math.floor(i / 7);
      node.style.gridArea = `${row} / ${(i % 7) + 1} / ${row + 1} / span ${n}`;
      if (node.scrollHeight + 7 < cells[i].clientHeight && node.scrollWidth <= node.clientWidth + 1) {
        cells.slice(i, i + n).forEach((c) => (c.dataset.occupied = 'notice'));
        return 'Notice fits in ' + n + ' empty ' + (n === 1 ? 'cell' : 'cells');
      }
    }
  }
  node.style.gridArea = '';
  node.classList.add('footer15');
  grid.after(node);
  fitBands(grid, !!opts.heights?.length);
  return opts.footer15 ? 'Notice in footer' : 'Notice moved to footer · too little empty space';
}
