// Draws the torn foot of the emails' receipt: `node backend/resources/email/draw.mjs`. Gmail removes inline SVG, so
// it travels as a PNG, twice as large as it shows. Its colours are those of App\Support\EmailColors; run this again when
// they change. Needs ImageMagick. logo.png beside it is the store's original logo, the site's own file for light paper.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const colors = readFileSync(path.join(here, '../../app/Support/EmailColors.php'), 'utf8');
const color = (name) => colors.match(new RegExp(`const ${name} = '(#[0-9A-F]{6})'`))[1];

// Drawn at four times its size, so that the edges come out smooth. It begins with a thin strip of the sheet.
const [width, height, tooth, deep] = [1840, 48, 64, 36];
const teeth = Array.from({ length: Math.ceil(width / tooth) }, (_, i) => `polygon ${i * tooth},3 ${(i + 1) * tooth},3 ${(i + 0.5) * tooth},${deep + 4}`);
execFileSync('magick', ['-size', `${width}x${height}`, `xc:${color('PAGE')}`, '-fill', color('SHEET'), '-draw', [`rectangle 0,0 ${width},3`, ...teeth].join(' '), '-filter', 'Box', '-resize', '50%', '-strip', `PNG24:${path.join(here, 'foot.png')}`]);
