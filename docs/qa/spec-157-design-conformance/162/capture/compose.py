"""Compose #162 reference | app pairs side by side (reference left) as JPEG.
Usage: python3 compose.py <shots dir> <out dir> [scale]"""
import sys, pathlib
from PIL import Image, ImageDraw
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
scale = float(sys.argv[3]) if len(sys.argv) > 3 else 0.6
out.mkdir(parents=True, exist_ok=True)
def pairs():
    for ref in sorted(src.glob('ref-*.png')):
        name = ref.name[4:-4]
        if name.startswith('daily-log-'):
            # R-INV «حركة اليوم» is Arabic and light only: one reference per viewport for the three roles.
            cell = name[len('daily-log-'):]
            for role in ('branch', 'online', 'admin'):
                yield ref, src / f'app-daily-log-{role}-{cell}.png', f'daily-log-{role}-{cell}'
        elif name.startswith('transfer-shortage-branch-'):
            # The prototype's partial receipt is seen by the receiving branch; the app's receiver is the online store.
            cell = name[len('transfer-shortage-branch-'):]
            yield ref, src / f'app-transfer-shortage-online-{cell}.png', f'transfer-shortage-{cell}'
        else:
            yield ref, src / f'app-{name}.png', name

for ref, app, name in pairs():
    if not app.exists():
        continue
    a, b = Image.open(ref).convert('RGB'), Image.open(app).convert('RGB')
    h = max(a.height, b.height)
    canvas = Image.new('RGB', (a.width + b.width + 24, h + 28), 'white')
    canvas.paste(a, (0, 28)); canvas.paste(b, (a.width + 24, 28))
    d = ImageDraw.Draw(canvas)
    reference = {
        'transfer-grid-light': 'Customer CatalogDialog',
        'refill-grid-dark': 'Customer CatalogDialog',
        'history-light': 'R-RS transfer card (no history modal)',
        'balances-light': 'R-RS stock summary (no balances modal)',
        'create-light': 'R-RS sample selection',
        'zero-stock-light': 'R-RS zero-stock details',
    }.get(name, 'R-RS/R-INV')
    d.text((8, 8), f'reference {reference}  |  {name}', fill='black')
    d.text((a.width + 32, 8), 'app', fill='black')
    canvas = canvas.resize((int(canvas.width * scale), int(canvas.height * scale)), Image.LANCZOS)
    canvas.save(out / f'{name}.jpg', quality=70)
    print(out / f'{name}.jpg')
