export function suggestedBreak(dates, rows) {
  let total = 0,
    score = Infinity,
    at = 0,
    costs = dates.map((day) => {
      const cost =
        1 +
        (rows[day] || []).reduce(
          (n, x) => n + 2 + Math.ceil((x.gridText || x.event.title).length / 26) + (x.sessions?.length || 0),
          0,
        );
      total += cost;
      return cost;
    });
  let before = 0;
  for (let i = 0; i < dates.length - 7; i += 7) {
    before += costs.slice(i, i + 7).reduce((a, b) => a + b, 0);
    const delta = Math.abs(total - 2 * before);
    if (delta < score) {
      score = delta;
      at = i + 7;
    }
  }
  return at;
}
export function protect15(it, fields) {
  if (!fields || !fields.length) return;
  const has = (k) => fields.includes(k),
    e = it.event,
    room = e.info?.room || '';
  it.required15 = fields;
  if (has('title')) {
    it.short = e.title;
    it.compact = '';
    if (it.program) it.program.continuation = '';
  }
  if (!it.program) {
    const values = [
      (e.startTime || has('time')) && it.when,
      has('title') ? e.title : it.short || e.title,
      (!it.short || has('room')) && (it.location || e.location),
      has('room') && room,
    ];
    it.gridText = [...new Set(values.filter(Boolean))].join(' · ');
    return;
  }
  if (!has('time') && !has('room') && !has('appendix')) return;
  it.program.layout = 'daily';
  it.usual = '';
  it.groupTimes15 = true;
  it.printDetail = it.sessions
    .map((s) =>
      [
        s.cancelled ? 'Cancelled' : '',
        (s.startTime || has('time')) && s.when,
        has('appendix') ? s.track : s.activity,
        s.location,
        has('room') && room,
      ]
        .filter(Boolean)
        .join(' · '),
    )
    .filter(Boolean)
    .join('\n');
  if (has('appendix')) it.printDetail += (it.printDetail ? ' · ' : '') + 'See itinerary';
}
export function reminder15(it, date) {
  const s = it.session,
    e = it.event;
  return [
    ...new Set(
      [
        date,
        it.cancelled ? 'Cancelled' : it.isTentative ? 'Tentative' : '',
        e.title,
        s?.activity,
        it.when,
        (it.location || e.location) === 'Federal Holiday' ? '' : it.location || e.location,
        e.info?.room,
      ].filter(Boolean),
    ),
  ].join(' · ');
}
