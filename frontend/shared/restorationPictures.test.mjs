import assert from 'node:assert/strict';
import test from 'node:test';

import { missingText, restorationPictures } from './specialRequests/restoration/pictures.js';

// The pictures of a restoration request (#415): clear names, one order, and words for what is missing.
const withPictures = (...kinds) => ({
  id: 12,
  restoration: {
    note: null,
    pictures: kinds.map((kind) => ({ kind, url: `/api/admin/special-requests/12/pictures/${kind}` })),
    has_proposal: kinds.includes('proposal'),
  },
});

test('the three pictures are named in both languages, the original first', () => {
  const request = withPictures('proposal', 'marked', 'original');
  assert.deepEqual(
    restorationPictures(request, false).map(({ name, url }) => [name, url]),
    [
      ['الصورة الأصلية', '/api/admin/special-requests/12/pictures/original'],
      ['مكان الكسر', '/api/admin/special-requests/12/pictures/marked'],
      ['التصوّر المقترح', '/api/admin/special-requests/12/pictures/proposal'],
    ],
  );
  assert.deepEqual(restorationPictures(request, true).map(({ name }) => name), ['Original photo', 'Damaged area', 'Proposed restoration']);
  assert.equal(missingText(request, false), null);
});

test('a missing proposal is said in words', () => {
  const request = withPictures('original', 'marked');
  assert.equal(restorationPictures(request, false).length, 2);
  assert.equal(missingText(request, false), 'لا يوجد تصوّر مقترح لهذا الطلب.');
  assert.equal(missingText(request, true), 'There is no proposed restoration for this request.');
});

test('a photo with words says that the damage was not marked either', () => {
  const request = withPictures('original');
  assert.equal(missingText(request, false), 'أرسل العميل صورة ووصفاً فقط: لم يحدّد مكان الكسر على الصورة، ولا يوجد تصوّر مقترح.');
  assert.equal(
    missingText(request, true),
    'The customer sent only a photo and a description: they did not mark the damaged area, and there is no proposed restoration.',
  );
});
