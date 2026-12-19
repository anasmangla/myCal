"""Package the files from the latest npm run build in a myCal/ directory."""

import json
import sys
from pathlib import Path
from time import localtime
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def pack(output):
    dist = Path(__file__).resolve().parents[1] / 'dist'
    files = json.loads((dist / 'files.json').read_text(encoding='utf-8'))
    assert {'index.html', 'planner-live.js', 'fresh-page.js', 'sync.php', '.htaccess', 'calendar.ics'} <= set(files)
    output.parent.mkdir(exist_ok=True, parents=True)
    with ZipFile(output, 'w') as archive:
        for name in files:
            path = (dist / name).resolve()
            if not path.is_relative_to(dist) or path.relative_to(dist).as_posix() != name:
                raise ValueError('Unexpected build path')
            entry = ZipInfo('myCal/' + name, localtime()[:6])
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(output) as archive:
        assert archive.testzip() is None
        assert all(e.external_attr >> 16 == 0o100644 for e in archive.infolist())
        print(len(files), 'public assets,', output.stat().st_size, 'bytes')


if __name__ == '__main__':
    pack(Path(sys.argv[1] if len(sys.argv) > 1 else 'dist/myCal-Bluehost.zip'))
