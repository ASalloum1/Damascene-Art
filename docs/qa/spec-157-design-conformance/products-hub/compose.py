"""Join #157 capture pairs side by side (reference left, app right) into comparison/*.jpg.

Usage: python3 -I compose.py [--labels-only] <run-output-dir> [<run-output-dir> ...]
Finds `<pair>--ref.png` and `<pair>--app.png` anywhere under the given folders; the runner's
`NNN-` sequence prefix is dropped.
"""
import pathlib
import re
import sys

from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parent / 'comparison'
OUT.mkdir(exist_ok=True)
labels_only = sys.argv[1:2] == ['--labels-only']
labels = {'02-batch-labels', '07-dedup-catalog'}
shots = {}
for root in sys.argv[2 if labels_only else 1:]:
    for path in pathlib.Path(root).rglob('*--*.png'):
        pair, side = re.sub(r'^\d+-', '', path.stem).rsplit('--', 1)
        if labels_only and pair not in labels:
            continue
        shots.setdefault(pair, {})[side] = path

made = 0
for pair, sides in sorted(shots.items()):
    if {'ref', 'app'} - sides.keys():
        print(f'incomplete pair {pair}: {sorted(sides)}')
        continue
    ref, app = (Image.open(sides[key]).convert('RGB') for key in ('ref', 'app'))
    label = 28
    canvas = Image.new('RGB', (ref.width + app.width + 16, max(ref.height, app.height) + label), 'white')
    canvas.paste(ref, (0, label))
    canvas.paste(app, (ref.width + 16, label))
    draw = ImageDraw.Draw(canvas)
    review = pair == '06-request-row'
    draw.text((8, 8), 'before 44252af6' if review else f'reference: {pair}', fill='black')
    draw.text((ref.width + 24, 8), 'after' if review else 'app', fill='black')
    canvas.save(OUT / f'{pair}.jpg', quality=70, optimize=True)
    made += 1
assert made == (len(labels) if labels_only else 6)
print(f'{made} pairs written to {OUT}')
