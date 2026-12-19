import {swatch} from './swatch.js';
export const mapUrl = (address) =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address);
function textNodes(n) {
  const iter = document.createTreeWalker(n, NodeFilter.SHOW_TEXT),
    all = [];
  while (iter.nextNode()) all.push(iter.currentNode);
  return all;
}
export function preparePrint(sheet, options) {
  const grid = sheet.querySelector('.month-grid');
  if(options.gray||options.inkPage)for(const n of sheet.querySelectorAll('[data-print-style15]')){
    const p=JSON.parse(n.dataset.printStyle15);
    n.classList.add('inkStyle15');swatch(n,{...p,pattern:p.inkPattern,patternColor:'',inkPattern:'',place:'top',treatment:'outline',strength:65,clearance:0,color:'#172238',edgeColor:'#182233'})
  }
  if (options.gameMarks === false) sheet.querySelectorAll('.matchMarks').forEach((n) => n.remove());
  if (options.weekDays) {
    const keep = new Set(options.weekDays);
    for (const c of grid.querySelectorAll('.day-cell')) {
      if (!keep.has(c.dataset.date)) {
        c.remove();
        continue;
      }
      const i=Math.floor(options.weekDays.indexOf(c.dataset.date)/7);
      c.style.gridRow=String(i+1)+' / '+(i+2);
    }
    for (const n of grid.querySelectorAll('.weekband')) {
      const i=Math.floor(options.weekDays.indexOf(n.dataset.from)/7);if(i<0){n.remove();continue}
      n.style.gridRow=String(i+1)+' / '+(i+2);
      n.dataset.row = i;
    }
    grid.style.gridTemplateRows = 'repeat('+options.weekDays.length/7+',minmax(0,1fr))';
    for (const scale of sheet.querySelectorAll('.dates13')) {
      const dates = [...grid.querySelectorAll('.day-cell[data-in-month=true]')].map(
        (c) => +c.dataset.date.slice(-2),
      );
      [...scale.children].forEach((c, i) => {
        if (!dates.includes(i + 1)) c.remove();
      });
    }
    const label = sheet.querySelector('.calendar-title-editor h2');
    if (label) label.append(' · ' + options.weekLabel);
    sheet.classList.add(options.large15?'split15':'singleWeek13');
  }
  const footnotes = new Map();
  for (const n of sheet.querySelectorAll('[data-key]')) {
    const note = options.notes14?.[n.dataset.key];
    if (note?.text) {
      const nodes = textNodes(n),
        found = nodes.findLast((t) => t.data.includes(note.text));
      if (found) {
        if (!footnotes.has(n.dataset.key)) footnotes.set(n.dataset.key, { ...note, num: footnotes.size + 1 });
        const i = found.data.lastIndexOf(note.text);
        found.data =
          found.data.slice(0, i) +
          '[' +
          footnotes.get(n.dataset.key).num +
          ']' +
          found.data.slice(i + note.text.length);
      }
    }
    const spec = options.wraps?.[n.dataset.key];
    if (!spec) continue;
    for (const t of textNodes(n)) {
      let str = t.data;
      if (str.includes(spec.title))
        str = str.replace(
          spec.title,
          () => spec.words.slice(0, spec.after).join(' ') + '\n' + spec.words.slice(spec.after).join(' '),
        );
      if (spec.place && spec.place.length <= 26)
        str = str.replaceAll(spec.place, spec.place.replaceAll(' ', '\u00a0'));
      t.data = str.replace(/(\d) (AM|PM)\b/gi, '$1\u00a0$2');
      if (t.data.includes('\n')) t.parentElement.style.setProperty('white-space', 'pre-line', 'important');
    }
  }
  if (footnotes.size) {
    let footer = sheet.querySelector('.programKey');
    if (!footer) {
      footer = document.createElement('div');
      footer.className = 'programKey';
      grid.after(footer);
    }
    for (const [key, { day, num, text }] of footnotes) {
      const row = document.createElement('div');
      row.dataset.key = key;
      row.dataset.from = day;
      row.className = 'footnote14';
      row.textContent = '[' + num + '] ' + day + ' · ' + text;
      footer.append(row);
    }
  }
}
export function mapRects(sheet, options) {
  const areas = [],
    base = sheet.getBoundingClientRect();
  const places = Object.entries(options.approvedMaps || {})
    .filter(([v, a]) => v.trim() && typeof a === 'string' && a.trim())
    .sort(([a], [b]) => b.length - a.length);
  if (!places.length) return areas;
  for (const n of sheet.querySelectorAll(
    '.event-chip,.weekband,.observance13,.keyItem,.keyTitle,.venueLegend',
  )) {
    for (const t of textNodes(n)) {
      const s = t.data.replace(/\u00a0/g, ' '),
        taken = [];
      for (const [v, a] of places) {
        let start = -1;
        while ((start = s.indexOf(v, start + 1)) >= 0) {
          const end = start + v.length;
          if (taken.some(([l, r]) => start < r && end > l)) continue;
          if (/[\p{L}\d]/u.test(s[start - 1] || '') || /[\p{L}\d]/u.test(s[end] || '')) continue;
          taken.push([start, end]);
          const r = document.createRange();
          r.setStart(t, start);
          r.setEnd(t, end);
          for (const b of r.getClientRects()) {
            if (
              b.width <= 0 ||
              b.height <= 0 ||
              b.bottom > base.bottom ||
              b.left < base.left ||
              b.right > base.right
            )
              continue;
            areas.push({
              x: (b.left - base.left) / base.width,
              y: (b.top - base.top) / base.height,
              w: b.width / base.width,
              h: b.height / base.height,
              url: mapUrl(a),
            });
          }
        }
      }
    }
  }
  return areas;
}
export function addLinks(doc, page, links, PDFString) {
  const { width, height } = page.getSize();
  for (const { x, y, w, h, url } of links) {
    if (!url.startsWith(mapUrl(''))) continue;
    const annotation = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [x * width, (1 - y - h) * height, (x + w) * width, (1 - y) * height],
      Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
    });
    page.node.addAnnot(doc.context.register(annotation));
  }
}
