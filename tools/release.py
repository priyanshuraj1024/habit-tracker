#!/usr/bin/env python3
"""Stamp a new version on every script/stylesheet link so browsers fetch fresh files after a push.

Run before committing:  python3 tools/release.py
It rewrites  './store.js'  ->  './store.js?v=<stamp>'  in all js/*.js imports, and the
<script>/<link> tags in index.html. Every file gets the same stamp, so each module loads once.
"""
import re, time, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
v = time.strftime('%Y%m%d%H%M%S')
pat_js = re.compile(r"""(from\s+['"]|import\(\s*['"])(\.{1,2}/[\w./-]+?\.js)(\?v=\w+)?(['"])""")
for f in (root / 'js').glob('*.js'):
    s = f.read_text()
    f.write_text(pat_js.sub(lambda m: f"{m[1]}{m[2]}?v={v}{m[4]}", s))
idx = root / 'index.html'
s = idx.read_text()
s = re.sub(r'(src="js/app\.js|href="css/styles\.css)(\?v=\w+)?"', lambda m: f'{m[1]}?v={v}"', s)
idx.write_text(s)
print('version', v)
