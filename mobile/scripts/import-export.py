"""Read a pen.dev HTML/Tailwind export; import its exact icon outlines.

The source is read-only. Isolated HTML frames for visual comparison go into .expo/.
"""
import base64
from collections import defaultdict
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]).read_text(encoding='utf-8')
offsets = [0]
for match in re.finditer('\n', source):
    offsets.append(match.end())


class Export(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.frames = {}
        self.icons = {}
        self.svg = None

    def position(self):
        line, column = self.getpos()
        return offsets[line - 1] + column

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        if tag in ['meta', 'link', 'br', 'img', 'input', 'hr']:
            return
        name = attributes.get('data-pencil-name')
        classes = attributes.get('class', '')
        is_phone = name and 'w-[390px]' in classes and re.search(r'h-\[(8\d\d|1\d\d\d)px\]', classes)
        self.stack.append((tag, self.position(), name if is_phone else None))
        if tag == 'svg' and 'data-icon-name' in attributes:
            self.svg = {'name': attributes['data-icon-name'], 'viewBox': attributes.get('viewbox', '0 0 24 24'), 'paths': []}
        if tag == 'path' and self.svg:
            self.svg['paths'].append({key: value for key, value in attributes.items() if key in ['d', 'fill-rule', 'clip-rule']})

    def handle_endtag(self, tag):
        if tag == 'svg' and self.svg:
            self.icons.setdefault(self.svg.pop('name'), self.svg)
            self.svg = None
        if self.stack and self.stack[-1][0] == tag:
            _, start, name = self.stack.pop()
            if name:
                self.frames.setdefault(name, source[start:self.position() + len(tag) + 3])


export = Export()
export.feed(source)
(root / 'src' / 'design' / 'icons.json').write_text(json.dumps(export.icons, separators=(',', ':')), encoding='utf-8')
reference = root / '.expo' / 'visual-reference'
reference.mkdir(parents=True, exist_ok=True)
head = source[source.index('<head>') + 6:source.index('</head>')]
head = re.sub(r'<style>\s*body\s*\{.*?</style>', '', head, flags=re.S)
screens = json.loads((root / 'src' / 'design' / 'screens.json').read_text(encoding='utf-8'))
for id, screen in screens.items():
    if screen['name'] in export.frames:
        html = '<!doctype html><html><head>' + head + '</head><body style="margin:0;background:#000;width:390px;height:844px;overflow:hidden">' + export.frames[screen['name']] + '</body></html>'
        (reference / f'{id}.html').write_text(html, encoding='utf-8')
print(f'Imported {len(export.icons)} original vector icons; wrote {len(export.frames)} HTML reference frames to .expo/visual-reference.')
