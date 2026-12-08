"""Import the AERIVA phone frames and their assets without interpreting the Mobbin board.

Usage: python scripts/import-pen.py path/to/AERIVA.pen
       python scripts/import-pen.py path/to/AERIVA_2.zip
The native renderer consumes these resolved design nodes, preserving the source IDs.
"""
import copy
import hashlib
import json
from pathlib import Path
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
if source.suffix.lower() == '.pen':
    design = source.read_bytes()
    read_asset = lambda name: (source.parent / name).read_bytes()
else:
    archive = zipfile.ZipFile(source)
    design = archive.read('AERIVA.pen')
    read_asset = archive.read
document = json.loads(design)
index = {}


def visit(node):
    index[node['id']] = node
    for child in node.get('children', []):
        visit(child)


for root in document['children']:
    visit(root)


def resolve(node):
    node = copy.deepcopy(node)
    if node['type'] == 'ref':
        target = copy.deepcopy(index[node['ref']])
        if target['type'] == 'variants':
            variant = node.get('variant', {})
            target = next((child for child in target['children']
                           if all(child.get('reusable', {}).get(key) == value
                                  for key, value in variant.items())), target['children'][0])
            target = copy.deepcopy(target)
        overrides = node.get('descendants', {})

        def apply(child):
            child.update(copy.deepcopy(overrides.get(child['id'], {})))
            for descendant in child.get('children', []):
                apply(descendant)

        apply(target)
        target.update({key: value for key, value in node.items()
                       if key not in ('type', 'ref', 'descendants', 'variant', 'children')})
        target['sourceRef'] = node['ref']
        node = target
    node['children'] = [resolve(child) for child in node.get('children', [])]
    if not node['children']:
        node.pop('children')
    return node


screens = {}


def collect(node, inside_screen=False):
    phone = (node.get('type') == 'frame' and node.get('width') == 390
             and isinstance(node.get('height'), (int, float)) and node['height'] >= 750)
    if phone and not inside_screen:
        screens[node['id']] = resolve(node)
        return
    for child in node.get('children', []):
        collect(child, inside_screen or phone)


for root in document['children']:
    if root.get('name', '').startswith('Flow '):
        collect(root)

assets = set()


def find_assets(node):
    fill = node.get('fill')
    if isinstance(fill, dict) and fill.get('type') == 'image':
        assets.add(fill['url'])
    for child in node.get('children', []):
        find_assets(child)


for screen in screens.values():
    find_assets(screen)
asset_root = ROOT / 'assets' / 'pen'
asset_root.mkdir(parents=True, exist_ok=True)
for asset in sorted(assets):
    (asset_root / Path(asset).name).write_bytes(read_asset(asset))
(asset_root / 'SF-Pro.ttf').write_bytes(read_asset('fonts/SF-Pro.ttf'))
output = ROOT / 'src' / 'design'
output.mkdir(parents=True, exist_ok=True)
(output / 'screens.json').write_text(json.dumps(screens, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
(output / 'tokens.json').write_text(json.dumps({key: value['value'] for key, value in document['variables'].items()}, indent=2), encoding='utf-8')
(output / 'assets.ts').write_text('/* Generated from the image fills in AERIVA.pen. */\nexport const penAssets: Record<string, number> = {\n' + '\n'.join(
    f"  {json.dumps(asset)}: require('../../assets/pen/{Path(asset).name}')," for asset in sorted(assets)) + '\n};\n', encoding='utf-8')
(output / 'source.json').write_text(json.dumps({
    'file': 'AERIVA.pen', 'sha256': hashlib.sha256(design).hexdigest(),
    'screens': len(screens), 'images': len(assets),
    'scope': 'Flow 01 through Flow 08; Apple Fitness reference board excluded',
}, indent=2), encoding='utf-8')
print(f'Imported {len(screens)} AERIVA screens and {len(assets)} original image assets.')
