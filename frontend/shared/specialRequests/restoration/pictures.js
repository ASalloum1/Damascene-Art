// The pictures of a restoration request (#415), by the API's `kind`: the customer's photo, the
// same photo with the damage marked on it, and the proposed restoration. A customer who only
// described the damage sent the photo alone.

const NAMES = {
  original: ['الصورة الأصلية', 'Original photo'],
  marked: ['مكان الكسر', 'Damaged area'],
  proposal: ['التصوّر المقترح', 'Proposed restoration'],
};

/** `{ kind, url, name }[]`, always in the order of NAMES. */
export function restorationPictures(request, english) {
  const byKind = new Map(request.restoration.pictures.map((picture) => [picture.kind, picture]));
  return Object.entries(NAMES)
    .filter(([kind]) => byKind.has(kind))
    .map(([kind, names]) => ({ kind, url: byKind.get(kind).url, name: names[english ? 1 : 0] }));
}

/** What the request came without, in words, or null when it has all three pictures. */
export function missingText(request, english) {
  if (request.restoration.has_proposal) return null;
  if (request.restoration.pictures.some(({ kind }) => kind === 'marked')) {
    return english ? 'There is no proposed restoration for this request.' : 'لا يوجد تصوّر مقترح لهذا الطلب.';
  }
  return english
    ? 'The customer sent only a photo and a description: they did not mark the damaged area, and there is no proposed restoration.'
    : 'أرسل العميل صورة ووصفاً فقط: لم يحدّد مكان الكسر على الصورة، ولا يوجد تصوّر مقترح.';
}
