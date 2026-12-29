#!/usr/bin/env python3
"""Get a release ready. Run before every commit:  python3 tools/release.py

1. Stamps a new version on every script and stylesheet link, so browsers fetch the new files straight away.
2. Writes that version and the full file list into sw.js, so the whole app is saved for offline use.
"""
import json, pathlib, re, time

root = pathlib.Path(__file__).resolve().parent.parent
v = time.strftime('%Y%m%d%H%M%S')
link = re.compile(r"""(from\s+['"]|import\(\s*['"])(\.{1,2}/[\w./-]+?\.js)(\?v=\w+)?(['"])""")
for f in (root / 'js').glob('*.js'):
    f.write_text(link.sub(lambda m: f"{m[1]}{m[2]}?v={v}{m[4]}", f.read_text()))
page = root / 'index.html'
page.write_text(re.sub(r'(src="js/app\.js|href="css/styles\.css)(\?v=\w+)?"', lambda m: f'{m[1]}?v={v}"', page.read_text()))

files = [f'{p.relative_to(root).as_posix()}?v={v}' for p in sorted([*root.glob('js/**/*.js'), *root.glob('css/*.css')])]
files += ['manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png']
sw = root / 'sw.js'
s = re.sub(r"const VERSION = '\w+';", f"const VERSION = '{v}';", sw.read_text())
sw.write_text(re.sub(r'const FILES = \[.*?\];', lambda _: 'const FILES = ' + json.dumps(files) + ';', s, flags=re.S))
print('version', v)
