// Resolve the occurrence at the pointer, including the middle of a weekly strip.
let active, target;
const mime = 'application/x-mycal-event';
function highlight(x, y) {
  const dest = document
    .elementsFromPoint(x, y)
    .find((n) => n.matches('#nextDrop, .day-cell[data-in-month="true"], #agenda section[data-day]'));
  if (target !== dest) {
    target?.classList.remove('eventTarget');
    target = dest;
    target?.classList.add('eventTarget');
  }
  active?.preview?.(dest,x,y);
}
function reset() {
  active?.preview?.(null);active = null;
  target?.classList.remove('eventTarget');
  target = null;
  document.body.classList.remove('draggingEvent','draggingTray');
}
function finish() {
  const date = target?.id==='nextDrop'?'next':target?.dataset.date || target?.dataset.day;
  const captured = active;
  reset();
  if (captured && date && date !== captured.item.occurrenceDate) captured.drop(captured.item, date);
}
export function enableEventDrag(button, itemAt, drop) {
  if (!drop) return;
  button.draggable = true;
  button.classList.add('draggableEvent');
  const start = (item) => {
    reset();
    active = { item, drop,preview:(dest,x,y)=>document.dispatchEvent(new CustomEvent('datepreview',{detail:{item,dest,x,y}})) };
    document.body.classList.add('draggingEvent');if(item.parked)document.body.classList.add('draggingTray');
  };
  button.ondragstart = (e) => {
    start(itemAt(e));
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData(mime, 'calendar');
  };
  button.ondragend = reset;
}
document.addEventListener(
  'dragover',
  (e) => {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    highlight(e.clientX, e.clientY);
    e.dataTransfer.dropEffect = target ? 'move' : 'none';
  },
  true,
);
document.addEventListener(
  'drop',
  (e) => {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    highlight(e.clientX, e.clientY);
    finish();
  },
  true,
);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && active) reset();
});
