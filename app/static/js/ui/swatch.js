import { themes, patterns } from '../features/program.js';
export const preset = (t) => ({
  name: t[1],
  color: t[2],
  pattern: t[4],
  size: 12,
  strength: 18,
  place: 'whole',
});
export function styleOf(it) {
  if (it?.paint) return { ...it.paint };
  const base = preset(themes.find((t) => t[0] === it?.program?.theme) || themes[0]);
  if (it?.program) base.pattern = it.program.pattern;
  else if (/^#[0-9a-f]{6}$/i.test(it?.event.color)) base.color = it.event.color;
  return base;
}
export const rgb = (c) =>
  (/^#[0-9a-f]{6}$/i.test(c) ? c : '#006858')
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16));
export function swatch(n, p, tint = false) {
  const [r, g, b] = rgb(p.color),
    c = `rgb(${r},${g},${b})`;
  const ink = 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#102039' : 'white';
  const pattern = patterns.indexOf(p.pattern),
    size = Math.max(4, Math.min(28, +p.size || 12)),
    alpha = Math.min(0.65, Math.max(0.05, +p.strength / 100 || 0.18));
  const shape = [
    '',
    '<path d="M-6 6L6 -6M-6 18L18 -6M6 18L18 6" stroke="' + ink + '" stroke-width="3"/>',
    '<circle cx="6" cy="6" r="2.7"/>',
    '<path d="M0 2h12v2H0zM0 6h12v1H0z"/>',
  ][pattern];
  n.style.setProperty('--programColor', c);
  n.style.setProperty('--programTint', `rgba(${r},${g},${b},.1)`);
  if (tint) return;
  const image = shape
    ? 'url("data:image/svg+xml;base64,' +
      btoa(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${p.place === 'top' ? 5 : size}" preserveAspectRatio="none" viewBox="0 0 12 12"><g fill="${ink}" opacity="${alpha}">${shape}</g></svg>`,
      ) +
      '")'
    : 'none';
  n.classList.add('styledItem');
  n.style.setProperty('background-color', c, 'important');
  n.style.setProperty('color', ink, 'important');
  const tab = p.place === 'left' || p.place === 'top';
  const target = tab ? document.createElement('i') : n;
  target.style.backgroundImage = image;
  if (tab && shape) {
    target.className = 'motifTab ' + p.place;
    n.prepend(target);
  }
}
