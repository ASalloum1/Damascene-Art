// The owner's 2026-12-11 rule (ADR 0037) covers the assistant's replies too:
// the model may answer with Eastern Arabic or Persian digits, and the chat shows 0-9.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { toLatinDigits } from '../../shared/toLatinDigits.mjs';
import { close, load } from './load.mjs';

after(close);
const { parseMarkdown } = await load('assistant/markdown.ts');

const textOf = (nodes) =>
  nodes.map((node) => (node.type === 'text' || node.type === 'code' || node.type === 'money' ? node.value : textOf(node.children))).join('');

test('toLatinDigits maps Eastern Arabic and Persian digits to 0-9 and keeps everything else', () => {
  assert.equal(toLatinDigits('٠١٢٣٤٥٦٧٨٩'), '0123456789');
  assert.equal(toLatinDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
  assert.equal(toLatinDigits('٣ قطع بسعر ١٢٠$'), '3 قطع بسعر 120$');
  assert.equal(toLatinDigits('١٢٬٥٠٠٫٧٥'), '12٬500٫75');
  assert.equal(toLatinDigits(''), '');
});

test('assistant replies show 0-9 before the Markdown is parsed', () => {
  const [paragraph] = parseMarkdown('٣ قطع بسعر ١٢٠$');
  assert.equal(paragraph.type, 'paragraph');
  assert.equal(paragraph.lines.map(textOf).join('\n'), '3 قطع بسعر $120');
});

test('Arabic thousands and decimal separators inside a number become "," and "."', () => {
  const [paragraph] = parseMarkdown('السعر ١٢٬٥٠٠٫٧٥ $ أو 2٬400 $');
  assert.equal(paragraph.lines.map(textOf).join('\n'), 'السعر $12,500.75 أو $2,400');
});

test('the Arabic separators stay as typed when they are not between two digits', () => {
  const [paragraph] = parseMarkdown('أ٬ب ٫ ٣٬ ٤');
  assert.equal(paragraph.lines.map(textOf).join('\n'), 'أ٬ب ٫ 3٬ 4');
});

test('digits inside bold text and list markers become 0-9 as well', () => {
  const [list] = parseMarkdown('١. **السعر ٤٥$**\n٢. التوصيل خلال ٣-٥ أيام');
  assert.equal(list.type, 'list');
  assert.equal(list.ordered, true);
  assert.deepEqual(list.items.map(textOf), ['السعر $45', 'التوصيل خلال 3-5 أيام']);
});

test('an assistant discount with a spaced minus keeps the sign with the amount', () => {
  const [paragraph] = parseMarkdown('خصم - 10.00 $، الإجمالي $ 185.50.');
  assert.equal(textOf(paragraph.lines[0]), 'خصم −$10، الإجمالي $185.50.');
});

test('only money in assistant prose changes, leaving code and links intact', () => {
  const [paragraph] = parseMarkdown('−10 $ أو +$ 8.00 أو $ 17، `5 $` https://example.test/6$');
  assert.equal(textOf(paragraph.lines[0]), '−$10 أو +$8 أو $17، 5 $ https://example.test/6$');
});

test('a hyphen between two amounts is a range, not a minus sign', () => {
  const cases = [
    ['$50-$100', '$50-$100'],
    ['50-100 $', '50-$100'],
    ['$50 - $100', '$50 - $100'],
    ['من $٥٠-$١٠٠ للقطعة', 'من $50-$100 للقطعة'],
    ['بين ٥٠-١٠٠ $ تقريباً', 'بين 50-$100 تقريباً'],
  ];
  for (const [reply, shown] of cases) {
    const [paragraph] = parseMarkdown(reply);
    assert.equal(textOf(paragraph.lines[0]), shown, reply);
  }
});
