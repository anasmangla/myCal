import {special15} from '../features/style15.js';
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
const lum = (c) =>
  c.reduce((y, v, i) => {
    const f = v / 255;
    return y + [0.2126, 0.7152, 0.0722][i] * (f <= 0.04045 ? f / 12.92 : ((f + 0.055) / 1.055) ** 2.4);
  }, 0);
export function fillTone(p) {
  const color = rgb(p.color);
  return p.treatment === 'outline'
    ? [255, 255, 255]
    : p.treatment === 'tint'
      ? color.map((v) => Math.round(213 + v * 0.165))
      : color;
}
export function contrast(p) {
  const base = fillTone(p),
    alpha =
      p.pattern === 'solid' || p.place !== 'whole' || +p.clearance
        ? 0
        : Math.min(0.65, Math.max(0.05, +p.strength / 100 || 0.18));
  return ['white', '#102039']
    .map((ink) => {
      const pen = ink === 'white' ? [255, 255, 255] : rgb(ink),
        l = lum(pen) + 0.05;
      const ratio = Math.min(
        ...[0, alpha].map((a) => {
          const v = lum(base.map((n, i) => n * (1 - a) + (p.patternColor?rgb(p.patternColor):pen)[i] * a)) + 0.05;
          return Math.max(v / l, l / v);
        }),
      );
      return { ink, ratio };
    })
    .sort((a, b) => b.ratio - a.ratio)[0];
}
export function faint16(p){
 if(p.pattern==='solid'||!p.patternColor)return false;
 const base=fillTone(p),mark=rgb(p.patternColor),opacity=(+p.strength||18)/100;
 const a=lum(base)+.05,b=lum(base.map((v,i)=>v*(1-opacity)+mark[i]*opacity))+.05;
 return Math.max(a/b,b/a)<1.25
}
export function swatch(n, p, tint = false) {
  n.querySelectorAll(':scope > .motifTab').forEach(x=>x.remove());
  if(p.inkPattern)n.dataset.printStyle15=JSON.stringify(p);else delete n.dataset.printStyle15;
  const symbol=special15.includes(p.pattern);
  if(symbol)p={...p,place:'top',clearance:0};
  const clearance = Math.max(0, Math.min(28, +p.clearance || 0));
  if (clearance && p.pattern !== 'solid') p = { ...p, place: 'left' };
  n.dataset.motif = p.pattern;

  const [r, g, b] = rgb(p.color),
    c = `rgb(${r},${g},${b})`;
  const { ink:textInk, ratio } = contrast(p);const ink=/^#[a-f0-9]{6}$/i.test(p.patternColor)?p.patternColor:textInk;
  const pattern = patterns.indexOf(p.pattern),
    size = Math.max(4, Math.min(28, +p.size || 12)),
    alpha = Math.min(0.65, Math.max(0.05, +p.strength / 100 || 0.18));
  const shape = [
    '',
    '<path d="M-6 6L6 -6M-6 18L18 -6M6 18L18 6" stroke="' + ink + '" stroke-width="3"/>',
    '<circle cx="6" cy="6" r="2.7"/>',
    '<path d="M0 2h12v2H0zM0 6h12v1H0z"/>',
    '<path d="M-1 3L6 9L13 3" stroke="' + ink + '" stroke-width="2.5" fill="none"/>',
    '<path d="M-1 6Q2 0 6 6T13 6" fill="none" stroke="' + ink + '" stroke-width="2.2"/>',
    '<path d="M0 0L12 12M12 0L0 12" stroke="' + ink + '" stroke-width="1.9"/>',
    '<path d="M6 1L11 6L6 11L1 6Z"/>',
    '<circle cx="6" cy="6" r="4" fill="none" stroke="'+ink+'" stroke-width="1.6"/>',
    '<rect x="2" y="2" width="8" height="8" stroke="'+ink+'" fill="none" stroke-width="1.6"/>'
  ][pattern];
  n.style.setProperty('--programColor', c);
  n.style.setProperty('--programTint', `rgba(${r},${g},${b},.1)`);
  const light = ['tint', 'outline'].includes(p.treatment);
  const edge=()=>{if(p.coHost)n.style.setProperty('border-right','4px solid '+p.edgeColor,'important')};
  if (tint && !p.treatment&&!symbol){edge();return}
  if (light) n.style.setProperty('border', '1.5px solid ' + c, 'important');
  else n.style.removeProperty('border');
  edge();
  const h=symbol?Math.round(size*.55)+1:p.place==='top'?5:size,w=symbol?h+Math.min(64,+p.spacing||12):size;
  n.dataset.treatment = p.treatment || 'solid';
  const image = shape
    ? 'url("data:image/svg+xml;base64,' +
      btoa(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" preserveAspectRatio="${symbol?'xMidYMid meet':'none'}" viewBox="0 0 12 12"><g fill="${ink}" opacity="${alpha}">${shape}</g></svg>`,
      ) +
      '")'
    : 'none';
  n.classList.add('styledItem');
  n.style.setProperty('background-color', 'rgb(' + fillTone(p).join(',') + ')', 'important');
  n.style.setProperty('color', textInk, 'important');
  n.style.removeProperty('padding-left');
  n.style.backgroundImage = 'none';
  const tab = p.place === 'left' || p.place === 'top';
  const target = tab ? document.createElement('i') : n;
  target.style.backgroundImage = image;
  if (tab && shape) {
    target.className = 'motifTab ' + p.place;
    if(symbol){target.style.setProperty('height',h+'px','important');target.style.backgroundRepeat='repeat-x';n.style.setProperty('padding-top',h+1+'px','important');n.dataset.symbol15='yes'}
    else if(n.dataset.symbol15){n.style.removeProperty('padding-top');delete n.dataset.symbol15}
    if (clearance) {
      target.style.setProperty('width', clearance + 'px', 'important');
      n.style.setProperty('padding-left', clearance + 4 + 'px', 'important');
    }
    n.prepend(target);
  }
  return ratio;
}
