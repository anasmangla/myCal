import {readPreference,savePreference} from '../storage/cloud.js';
import fallback from '../data/buffalo-games.js';
const teams = {
  nhl: { name: 'Sabres', sport: 'hockey', link: 'https://www.nhl.com/sabres/schedule/' },
  nfl: { name: 'Bills', sport: 'football', link: 'https://www.buffalobills.com/schedule/' },
};
const enabled = new Set();
const loaded = new Map(),
  requests = new Map();
const calendar = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function season(key, month) {
  const year = Number(month.slice(0, 4)),
    second = Number(month.slice(5, 7)) >= 7;
  return year + (key === 'nhl' ? Number(second) : Number(second) - 1);
}
function parse(key, phase, game) {
  const c = game.competitions?.[0],
    opponent = c?.competitors?.find((t) => t.team?.abbreviation !== 'BUF');
  if (
    !opponent ||
    !c.competitors.some((t) => t.team?.abbreviation === 'BUF') ||
    /cancel|postpon/i.test(c.status?.type?.name)
  )
    return [];
  const parts = Object.fromEntries(calendar.formatToParts(new Date(game.date)).map((p) => [p.type, p.value]));
  const month = parts.year + '-' + parts.month;
  const valid = game.timeValid !== false && c.timeValid !== false && !/TBD/i.test(c.status?.type?.detail || '');
  return [
    [
      key,
      phase,
      game.id,
      valid ? month + '-' + parts.day : month,
      valid ? parts.hour + ':' + parts.minute : '',
      opponent.team.shortDisplayName,
      opponent.homeAway === 'away',
      c.venue?.fullName || '',
    ],
  ];
}
function getGames(key, month) {
  const id = key + season(key, month);
  return (loaded.get(id)?.rows || fallback.filter((r) => r[0] === key)).filter(
    (r) => r[3].slice(0, 7) === month,
  );
}
async function refresh(key, month, draw) {
  const year = season(key, month),
    id = key + year;
  if (requests.has(id)) return;
  requests.set(id, true);
  const rows = fallback.filter((r) => r[0] === key && season(key, r[3]) === year);
  let offline = false;
  try {
    const cached = JSON.parse(localStorage.getItem('games.' + id));
    if (cached?.rows.length) {
      loaded.set(id, cached);
      if (Date.now() - cached.time < 3600000) {
        draw();
        return;
      }
    }
  } catch {}
  await Promise.all(
    [1, 2, 3].map(async (phase) => {
      try {
        const url = `https://site.api.espn.com/apis/site/v2/sports/${teams[key].sport}/${key}/teams/buf/schedule?season=${year}&seasontype=${phase}`;
        const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(12000) });
        if (!res.ok) throw Error('Schedule unavailable');
        const payload = await res.json();
        if (!Array.isArray(payload.events)) throw Error('No schedule');
        const games = payload.events
          .filter((e) => Number(e.season?.year) === year && Number(e.seasonType?.type) === phase)
          .flatMap((e) => parse(key, phase, e));
        if (!games.length) return;
        for (let n = rows.length - 1; n >= 0; n--) if (rows[n][1] === phase) rows.splice(n, 1);
        rows.push(...games);
      } catch {
        if (phase === 2) offline = true;
      }
    }),
  );
  const fresh = { rows, offline, time: Date.now() };
  if (!offline || !loaded.has(id)) loaded.set(id, fresh);
  else loaded.get(id).offline = true;
  if (rows.length && !offline)
    try {
      localStorage.setItem('games.' + id, JSON.stringify(fresh));
    } catch {}
  if (enabled.has(key)) draw();
}
export function gamesFor(month,leagues) {
  return [...(leagues??enabled)].flatMap((key) =>
    getGames(key, month)
      .filter((r) => r[4])
      .map(([league, phase, id, date, time, opponent, home, location]) => ({
        id: league + '-' + date + '-' + opponent,
        title: teams[league].name + (home ? ' vs. ' : ' at ') + opponent,
        league,opponent,
        source: 'sports',
        startDate: date,
        endDate: date,
        startTime: time,
        allDay: false,
        location,
        category: 'Buffalo ' + teams[league].name,
        link: teams[league].link,
        notes: (home ? 'Home' : 'Away') + ' · ' + ['', 'Preseason', 'Regular season', 'Postseason'][phase],
        recurrenceType: 'none',
      })),
  );
}
export const prepareSports=(month,leagues)=>Promise.all(leagues.map(key=>refresh(key,month,()=>{})));
export function gameStatus(key,month){
 const id=key+season(key,month),r=loaded.get(id);
 return !r?requests.has(id)?'Checking schedule':'Switch on to refresh':r.offline?'Offline · Saved data':r.rows?.length?'':'Schedule not published'
}
export function syncSports(state, api) {
  const month = state.doc.month,
    status = document.getElementById('sportsStatus');
  status.replaceChildren();
  for (const [key, team] of Object.entries(teams)) {
    const toggle = document.getElementById(key + 'Toggle');
    if (!toggle.onchange) {
      toggle.checked = readPreference(key,'off') === 'on';
      if (toggle.checked) enabled.add(key);
      toggle.onchange = () => {
        if (toggle.checked) enabled.add(key);
        else enabled.delete(key);
        savePreference(key,toggle.checked?'on':'off');
        api.draw();
      };
    }
    if (!enabled.has(key)) continue;
    refresh(key, month, api.draw);
    const result = loaded.get(key + season(key, month));
    const list = getGames(key, month),
      n = list.filter((r) => r[4]).length;
    const a = document.createElement('a');
    a.target = '_blank';
    a.rel = 'noopener';
    a.href = team.link;
    const pending = list
      .filter((r) => !r[4])
      .map((r) => (r[6] ? 'vs. ' : 'at ') + r[5] + ' · date and time TBD');
    a.textContent =
      [
        team.name +
          ' · ' +
          (n ? n + ' game' + (n === 1 ? '' : 's') : result ? 'No dated games' : 'Checking schedule…'),
        ...pending,
        result?.offline ? 'Saved schedule · Check team site' : !result && n ? 'Updating…' : '',
      ]
        .filter(Boolean)
        .join(' · ') + ' ↗';
    status.append(a);
  }
}
