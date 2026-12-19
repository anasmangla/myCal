import nhl from '../data/logos-nhl.js';
import nfl from '../data/logos-nfl.js';

// Both leagues have a Jets and a Panthers team. Resolve team names within the league.
export function teamMarks(e) {
  const teams = e.league === 'nhl' ? nhl : e.league === 'nfl' ? nfl : null;
  if (!teams) return [];
  const local = e.league === 'nhl' ? 'Sabres' : 'Bills';
  return [local, e.opponent]
    .filter((t) => Object.hasOwn(teams, t))
    .map((name) => ({ name, src: teams[name] }));
}

export function matchup(e) {
  if (!e.league) return '';
  const marks = teamMarks(e);
  if (!marks.length) return '';
  return (
    '<span class="matchMarks" aria-hidden="true">' +
    marks
      .map(({ src }) => '<img src="' + src + '" alt="" width="18" height="18" draggable="false">')
      .join('') +
    '</span>'
  );
}

const abbreviations = {
  nhl: {
    Avalanche: 'COL',
    Blackhawks: 'CHI',
    'Blue Jackets': 'CBJ',
    Blues: 'STL',
    Bruins: 'BOS',
    Canadiens: 'MTL',
    Canucks: 'VAN',
    Capitals: 'WSH',
    Devils: 'NJD',
    Ducks: 'ANA',
    Flames: 'CGY',
    Flyers: 'PHI',
    'Golden Knights': 'VGK',
    Hurricanes: 'CAR',
    Islanders: 'NYI',
    Jets: 'WPG',
    Kings: 'LAK',
    Kraken: 'SEA',
    Lightning: 'TBL',
    Mammoth: 'UTA',
    'Maple Leafs': 'TOR',
    Oilers: 'EDM',
    Panthers: 'FLA',
    Penguins: 'PIT',
    Predators: 'NSH',
    Rangers: 'NYR',
    'Red Wings': 'DET',
    Sabres: 'BUF',
    Senators: 'OTT',
    Sharks: 'SJS',
    Stars: 'DAL',
    Wild: 'MIN',
  },
  nfl: {
    '49ers': 'SF',
    Bears: 'CHI',
    Bengals: 'CIN',
    Bills: 'BUF',
    Broncos: 'DEN',
    Browns: 'CLE',
    Buccaneers: 'TB',
    Cardinals: 'ARI',
    Chargers: 'LAC',
    Chiefs: 'KC',
    Colts: 'IND',
    Commanders: 'WSH',
    Cowboys: 'DAL',
    Dolphins: 'MIA',
    Eagles: 'PHI',
    Falcons: 'ATL',
    Giants: 'NYG',
    Jaguars: 'JAX',
    Jets: 'NYJ',
    Lions: 'DET',
    Packers: 'GB',
    Panthers: 'CAR',
    Patriots: 'NE',
    Raiders: 'LV',
    Rams: 'LAR',
    Ravens: 'BAL',
    Saints: 'NO',
    Seahawks: 'SEA',
    Steelers: 'PIT',
    Texans: 'HOU',
    Titans: 'TEN',
    Vikings: 'MIN',
  },
};
export function gameLabel(it) {
  const e = it.event;
  if (!it.gameLook || it.gameLook === 'full') return it.short || e.title;
  const opp = abbreviations[e.league]?.[e.opponent] || e.opponent || 'TBD';
  return 'BUF' + (e.title.includes(' at ') ? ' @ ' : ' vs. ') + opp;
}
