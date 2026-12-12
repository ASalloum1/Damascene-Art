# #252 round 6 stand-in scenes: each seeded catalog tile's product set into a drawn room.
# Usage: python3 make_scenes.py <catalog-images dir> <out dir>
import sys, os, random
from PIL import Image, ImageDraw, ImageFilter, ImageChops

SRC, OUT = sys.argv[1], sys.argv[2]
W, H = 960, 720
ROOMS = {
    'evening': dict(wall=((200, 160, 110), (150, 112, 74)), arch=(120, 84, 52), table=((110, 72, 42), (70, 44, 26)), lip=(140, 98, 60), light=(255, 214, 150), glow=0.55),
    'morning': dict(wall=((236, 228, 214), (214, 202, 184)), arch=(198, 184, 162), table=((232, 230, 226), (200, 198, 194)), lip=(246, 244, 240), light=(255, 250, 236), glow=0.45, marble=True),
    'courtyard': dict(wall=((224, 206, 176), (196, 174, 140)), arch=(176, 150, 112), table=((150, 112, 78), (112, 80, 52)), lip=(170, 130, 92), light=(255, 236, 196), glow=0.5),
}
PLAN = {
    'damascus-lantern.jpg': 'evening', 'wooden-box.jpg': 'courtyard', 'ceramic-vase.jpg': 'morning',
    'copper-tray.jpg': 'evening', 'mosaic-mirror.jpg': 'courtyard', 'gift-basket.jpg': 'morning',
    'ramadan-candle-set.jpg': 'evening', 'wall-hanging.jpg': 'courtyard',
}
TABLE_Y = 470

def vgrad(size, top, bottom):
    w, h = size
    g = Image.new('RGB', (1, h))
    for y in range(h):
        t = y / max(1, h - 1)
        g.putpixel((0, y), tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return g.resize((w, h))

def product_cutout(path):
    tile = Image.open(path).convert('RGB')
    body = tile.crop((0, 0, tile.width, int(tile.height * 0.78)))
    bg = body.getpixel((4, 4))
    diff = ImageChops.difference(body, Image.new('RGB', body.size, bg)).convert('L')
    mask = diff.point(lambda v: 255 if v > 38 else 0).filter(ImageFilter.MedianFilter(5))
    box = mask.getbbox()
    return body.crop(box), mask.crop(box)

def scene(name, room):
    r = ROOMS[room]
    rnd = random.Random(name)
    img = vgrad((W, TABLE_Y), *r['wall']).resize((W, H))
    img.paste(vgrad((W, H - TABLE_Y), *r['table']), (0, TABLE_Y))
    # A Damascene arch niche on the wall behind the product.
    niche = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(niche)
    cx, aw = W // 2, 340
    d.rectangle((cx - aw // 2, 210, cx + aw // 2, TABLE_Y), fill=255)
    d.ellipse((cx - aw // 2, 40, cx + aw // 2, 380), fill=255)
    niche = niche.filter(ImageFilter.GaussianBlur(3))
    img.paste(Image.new('RGB', (W, H), r['arch']), (0, 0), niche.point(lambda v: int(v * 0.55)))
    # Window light falling across the wall.
    light = Image.new('L', (W, H), 0)
    ImageDraw.Draw(light).polygon([(60, 0), (360, 0), (620, TABLE_Y), (300, TABLE_Y)], fill=255)
    light = light.filter(ImageFilter.GaussianBlur(60))
    img.paste(Image.new('RGB', (W, H), r['light']), (0, 0), light.point(lambda v: int(v * r['glow'])))
    # The table's lit front lip and some grain or veins.
    d = ImageDraw.Draw(img)
    d.rectangle((0, TABLE_Y, W, TABLE_Y + 8), fill=r['lip'])
    for _ in range(40):
        y = rnd.randint(TABLE_Y + 14, H)
        shade = rnd.randint(-14, 10)
        col = tuple(max(0, min(255, c + shade)) for c in r['table'][1])
        if r.get('marble'):
            x0 = rnd.randint(-200, W)
            d.line([(x0, y), (x0 + rnd.randint(120, 380), y + rnd.randint(-30, 30))], fill=(185, 182, 178), width=1)
        else:
            d.line([(0, y), (W, y + rnd.randint(-3, 3))], fill=col, width=rnd.choice([1, 1, 2]))
    # The product, standing on the table with a soft contact shadow.
    prod, mask = product_cutout(os.path.join(SRC, name))
    scale = 270 / prod.height
    pw, ph = max(1, int(prod.width * scale)), 270
    if pw > 360:
        scale = 360 / prod.width
        pw, ph = 360, max(1, int(prod.height * scale))
    prod = prod.resize((pw, ph), Image.LANCZOS)
    mask = mask.resize((pw, ph), Image.LANCZOS)
    px, py = (W - pw) // 2, TABLE_Y + 26 - ph
    shadow = Image.new('L', (W, H), 0)
    ImageDraw.Draw(shadow).ellipse((px - 20, TABLE_Y + 10, px + pw + 20, TABLE_Y + 44), fill=150)
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    img.paste(Image.new('RGB', (W, H), (20, 12, 6)), (0, 0), shadow)
    shade = vgrad((pw, ph), (255, 255, 255), (170, 160, 150)).convert('RGB')
    side = Image.new('L', (pw, 1))
    for x in range(pw):
        side.putpixel((x, 0), int(255 - 70 * (x / max(1, pw - 1))))
    side = side.resize((pw, ph)).convert('RGB')
    prod = ImageChops.multiply(ImageChops.multiply(prod, shade), side)
    img.paste(prod, (px, py), mask)
    # A warm vignette.
    vig = Image.new('L', (W, H), 0)
    ImageDraw.Draw(vig).ellipse((-W * 0.25, -H * 0.3, W * 1.25, H * 1.3), fill=255)
    vig = vig.filter(ImageFilter.GaussianBlur(120))
    img = Image.composite(img, Image.new('RGB', (W, H), (40, 26, 16)), vig.point(lambda v: int(150 + v * 105 / 255)))
    return img

os.makedirs(OUT, exist_ok=True)
for name, room in PLAN.items():
    scene(name, room).save(os.path.join(OUT, name), 'JPEG', quality=80, optimize=True, progressive=True)
    print(name, os.path.getsize(os.path.join(OUT, name)))
