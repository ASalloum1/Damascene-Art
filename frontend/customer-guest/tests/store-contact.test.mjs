// The store's phone, WhatsApp, email and Instagram have one place, src/lib/contact.ts, so that a new number is typed once.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { toLatinDigits } from '../../shared/toLatinDigits.mjs';
import { close, load } from './load.mjs';

after(close);
const { STORE_CONTACT } = await load('lib/contact.ts');
const { parseMarkdown } = await load('assistant/markdown.ts');

const repo = path.resolve(import.meta.dirname, '../../..'), HOME = 'frontend/customer-guest/src/lib/contact.ts';
// The code of the site and of the assistant. The branches of the demo shop have numbers of their own (backend/database/demo).
const CODE = ['frontend/customer-guest', 'frontend/shared', 'ai-services/damascene-chatbot'];
const TEXT = /\.(css|html|jsx?|json|md|mjs|py|svg|tsx?|txt|webmanifest|xml|ya?ml)$/;

const escaped = (words) => words.replace(/[.+*?^${}()|[\]\\]/g, '\\$&');
/** The digits with whatever may stand between them, and without the +963 that is 0 inside the country. */
const digits = (text) => text.replace(/\D/g, '').replace(/^963/, '').split('').join(String.raw`[\s().-]*`);
const copies = [
  new RegExp(digits(STORE_CONTACT.phone.text)), new RegExp(digits(STORE_CONTACT.whatsapp.text)),
  new RegExp(escaped(STORE_CONTACT.email.text), 'i'), new RegExp(`${escaped(STORE_CONTACT.instagram.text)}|instagram\\.com/\\w`, 'i'),
];
const copyIn = (words) => copies.map((one) => one.exec(toLatinDigits(words))?.[0]).filter(Boolean);

test('no other file of the site or the assistant has a copy of the store\'s numbers and addresses', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--deduplicate', '--', ...CODE], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n').filter((file) => TEXT.test(file) && !file.endsWith('package-lock.json'));
  assert.ok(files.includes(HOME) && files.includes('ai-services/damascene-chatbot/damascene_knowledge_base.json'));
  const found = files.map((file) => [file, copyIn(readFileSync(path.join(repo, file), 'utf8'))]).filter(([, all]) => all.length);
  assert.deepEqual(found.map(([file]) => file), [HOME]);
  assert.equal(found[0][1].length, copies.length);
});

test('a copy is found however it is written', () => {
  const national = STORE_CONTACT.phone.text.replace('+963 ', '0');
  for (const copy of [national, national.replaceAll(' ', '-'), national.replaceAll(' ', ''), STORE_CONTACT.phone.href, STORE_CONTACT.whatsapp.href, STORE_CONTACT.instagram.href]) assert.equal(copyIn(copy).length, 1, copy);
  assert.equal(copyIn(national.replace(/\d/g, (digit) => String.fromCodePoint(0x660 + Number(digit)))).length, 1);
});

test('a link goes where its text says', () => {
  const { email, phone, whatsapp, instagram } = STORE_CONTACT, bare = ({ text }) => text.replaceAll(' ', '');
  assert.deepEqual([email.href, phone.href, whatsapp.href, instagram.href], [`mailto:${email.text}`, `tel:${bare(phone)}`, `https://wa.me/${bare(whatsapp).slice(1)}`, `https://www.instagram.com/${instagram.text.slice(1)}`]);
});

const said = (words) => parseMarkdown(words)[0].lines[0];
const line = (name) => ({ type: 'contact', ...STORE_CONTACT[name] });
const text = (value) => ({ type: 'text', value });

test('the name of a line in an answer becomes the line', () => {
  assert.deepEqual(said('اتصلوا بنا على {phone}، أو على واتساب {whatsapp}.'), [text('اتصلوا بنا على '), line('phone'), text('، أو على واتساب '), line('whatsapp'), text('.')]);
  assert.deepEqual(said('**{email}**'), [{ type: 'strong', children: [line('email')] }]);
  // However the assistant dresses it.
  for (const dressed of ['`{phone}`', '{Phone}']) assert.deepEqual(said(dressed), [line('phone')]);
  assert.deepEqual(said('[راسلونا]({whatsapp})'), [text('راسلونا '), line('whatsapp')]);
});

test('only the four names are lines, and half a name does not show while an answer is written', () => {
  assert.deepEqual(said('قطعة {size} هنا'), [text('قطعة '), text('{size}'), text(' هنا')]);
  assert.deepEqual(said('{constructor}'), [text('{constructor}')]);
  assert.deepEqual(said('اتصلوا بنا على {pho'), [text('اتصلوا بنا على ')]);
});
