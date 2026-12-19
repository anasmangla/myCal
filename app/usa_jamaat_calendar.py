from __future__ import annotations

import json
from datetime import date
from functools import lru_cache
from pathlib import Path


USA_JAMAAT_COLOR = '#fff7ed'
DATA_DIR = Path(__file__).resolve().parent / 'static' / 'data'


@lru_cache(maxsize=4)
def load_usa_jamaat_calendar(year: int = 2026) -> dict:
    path = DATA_DIR / f'usa-jamaat-calendar-{year}.json'
    if not path.exists():
        return {'year': year, 'eventCount': 0, 'events': []}
    return json.loads(path.read_text(encoding='utf-8'))


@lru_cache(maxsize=4)
def load_usa_jamaat_events(year: int = 2026) -> tuple[dict, ...]:
    payload = load_usa_jamaat_calendar(year)
    events = []
    for item in payload.get('events', []):
        events.append(
            {
                **item,
                'start_date': date.fromisoformat(item['startDate']),
                'end_date': date.fromisoformat(item['endDate']),
            }
        )
    return tuple(events)


def usa_jamaat_events_for_month(visible_start: date, visible_end: date) -> list[dict]:
    return [
        item
        for year in range(visible_start.year, visible_end.year + 1)
        for item in load_usa_jamaat_events(year)
        if item['end_date'] >= visible_start and item['start_date'] <= visible_end
    ]
