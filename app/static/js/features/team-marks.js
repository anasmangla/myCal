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
