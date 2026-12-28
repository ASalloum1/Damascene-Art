import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { limitHint } = await load('orders/checkoutFacts.ts');
const said = (most, lang) => { const { before, link, after: rest } = limitHint(18, most, lang); return (before + link.text + rest).replace(/[\u2068\u2069]/g, ''); };

test('the hint about the most of one product reads well for one, and leads to a message about that product', () => {
  assert.equal(said(1, 'ar'), 'تحتاج أكثر من واحد؟ تواصل معنا');
  assert.equal(said(1, 'en'), 'Need more than one? Contact us');
  assert.equal(said(5, 'ar'), 'تحتاج أكثر من 5؟ تواصل معنا');
  assert.equal(said(5, 'en'), 'Need more than 5? Contact us');
  assert.equal(limitHint(18, 1, 'ar').link.to, '/contact?product=18');
});
