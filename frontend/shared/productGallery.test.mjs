import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addFilesToImages,
  addSceneToImages,
  activeImagesCount,
  addDraftSceneToImages,
  buildProposalSubmission,
  directAddGalleryFields,
  draftSceneImage,
  gallerySceneDraftId,
  draftGallerySubmission,
  galleryErrorMessage,
  gallerySaveErrorMessage,
  imagesFromProductGallery,
  moveImage,
  rejectedUploadName,
  orderedGalleryForDisplay,
  proposalEntriesToImages,
  removeImage,
  reorderImages,
  restoreImageFromRemoval,
  setPrimaryImage,
} from './productGallery.mjs';

const MB = 1024 * 1024;
const file = (name, type = 'image/jpeg', size = MB) => ({ name, type, size });
let urlCounter = 0;
const createUrl = (f) => `blob:${f.name}:${(urlCounter += 1)}`;
const img = (id, extra = {}) => ({ id, url: `/img/${id}.jpg`, source: 'uploaded', isPrimary: false, ...extra });
const view = (list) => list.map((image) => `${image.id}${image.isPrimary ? '*' : ''}${image.reviewChange === 'removed' ? '-' : ''}`);

test('the first accepted photo becomes primary and later photos keep their upload order', () => {
  const result = addFilesToImages([], [file('a.jpg'), file('b.png', 'image/png'), file('c.webp', 'image/webp')], { createUrl });
  assert.deepEqual(result.errors, []);
  assert.equal(result.addedCount, 3);
  assert.deepEqual(result.nextImages.map((image) => [image.name, image.isPrimary, image.sortOrder]), [['a.jpg', true, 0], ['b.png', false, 1], ['c.webp', false, 2]]);
  assert.equal(result.nextImages[0].file.name, 'a.jpg');
});

test('unsupported, oversized and over-limit files are reported one by one while valid files are kept', () => {
  const current = [img('1', { isPrimary: true }), img('2'), img('3')];
  const result = addFilesToImages(current, [
    file('vector.svg', 'image/svg+xml'),
    file('raw.png', 'image/png', 5 * MB + 1),
    file('ok-1.jpg'),
    file('edge.png', 'image/png', 5 * MB),
    file('sixth.jpg'),
  ], { createUrl });
  assert.deepEqual(result.errors.map((error) => [error.code, error.fileName]), [['type', 'vector.svg'], ['size', 'raw.png'], ['limit', 'sixth.jpg']]);
  assert.deepEqual(result.nextImages.map((image) => image.name ?? image.id), ['1', '2', '3', 'ok-1.jpg', 'edge.png']);
  assert.equal(activeImagesCount(result.nextImages), 5);
  assert.equal(result.nextImages.filter((image) => image.isPrimary).length, 1);
});

test('removed proposal photos do not use one of the five slots', () => {
  const current = [img('1', { isPrimary: true }), img('2'), img('3'), img('4'), img('5', { reviewChange: 'removed' })];
  const result = addFilesToImages(current, [file('new.jpg'), file('again.jpg')], { createUrl, reviewChange: 'added' });
  assert.deepEqual(result.errors.map((error) => error.code), ['limit']);
  assert.equal(result.addedCount, 1);
  assert.equal(result.nextImages.at(-1).reviewChange, 'added');
});

test('error messages are written in the chosen language with Western digits', () => {
  assert.match(galleryErrorMessage({ code: 'limit' }, 'en'), /5/);
  assert.match(galleryErrorMessage({ code: 'size', fileName: 'raw.png', size: 6.4 * MB }, 'ar'), /raw\.png.*5 MB.*6\.4/);
  assert.match(galleryErrorMessage({ code: 'type', fileName: 'x.svg' }, 'ar'), /JPEG/);
  assert.doesNotMatch(galleryErrorMessage({ code: 'last-image' }, 'ar'), /[٠-٩]/);
});

test('a 422 upload names the first file a per-file rule rejected', () => {
  const files = [file('ok.png'), file('broken.png')];
  assert.equal(rejectedUploadName({ 'images.1': ['The images.1 field must be an image.'] }, files), 'broken.png');
  assert.equal(rejectedUploadName({ 'images.4': ['too large'] }, files), '');
  assert.equal(rejectedUploadName({ images: ['A product can have no more than five images.'] }, files), null);
  assert.equal(rejectedUploadName(undefined, files), null);
  assert.equal(
    galleryErrorMessage({ code: 'server-rejected', fileName: 'broken.png' }, 'ar'),
    'رفض الخادم الصورة "broken.png": الصيغ المسموحة هي JPEG وPNG وWebP بحجم لا يتجاوز 5 MB.',
  );
  assert.match(galleryErrorMessage({ code: 'server-rejected', fileName: '' }, 'en'), /^The server rejected "Image": only JPEG, PNG, and WebP images up to 5 MB/);
});

test('a failed live gallery save is explained in the staff language, never in the server text', () => {
  const rejected = (errors, message = 'The given data was invalid.') => ({ status: 422, message, body: { message, errors } });
  const lastImage = rejected({ image: ['A product must keep at least one image.'] }, 'A product must keep at least one image.');
  assert.equal(
    gallerySaveErrorMessage(lastImage, [], 'ar'),
    'لا يمكن حذف الصورة الوحيدة المتبقية: يجب أن يحتفظ كل منتج بصورة واحدة على الأقل.',
  );
  assert.equal(
    gallerySaveErrorMessage(lastImage, [], 'en'),
    'Cannot delete the last remaining photo: every product must keep at least 1 photo.',
  );
  assert.equal(
    gallerySaveErrorMessage(rejected({ 'images.1': ['The images.1 field must be an image.'] }), [file('ok.png'), file('broken.png')], 'ar'),
    'رفض الخادم الصورة "broken.png": الصيغ المسموحة هي JPEG وPNG وWebP بحجم لا يتجاوز 5 MB.',
  );
  assert.equal(
    gallerySaveErrorMessage(rejected({ images: ['A product can have no more than five images.'] }), [file('sixth.png')], 'ar'),
    'تم الوصول للحد الأقصى (5 صور لكل منتج). احذف صورة لإضافة أخرى.',
  );
  assert.equal(
    gallerySaveErrorMessage(rejected({ order: ['Reorder must include every product image exactly once.'] }), [], 'ar'),
    'تغيّر المعرض في نافذة أخرى. راجع الصور المعروضة الآن ثم حاول مجدداً.',
  );
  assert.equal(
    gallerySaveErrorMessage(rejected({ order: ['Reorder must include every product image exactly once.'] }), [], 'en'),
    'The gallery changed in another window. Check the photos shown now and try again.',
  );
  assert.equal(
    gallerySaveErrorMessage(rejected({ replacement_image_id: ['Choose another image in this gallery.'] }), [], 'en'),
    'Choose another photo in this gallery to become the primary.',
  );
  // The reorder route's per-entry rules (`order.*`: required, integer, distinct) answer on `order.<index>` (#243).
  assert.equal(
    gallerySaveErrorMessage(rejected({ 'order.1': ['The order.1 field has a duplicate value.'] }), [], 'ar'),
    'تغيّر المعرض في نافذة أخرى. راجع الصور المعروضة الآن ثم حاول مجدداً.',
  );
  assert.equal(
    gallerySaveErrorMessage(rejected({ 'order.0': ['The order.0 field must be an integer.'] }), [], 'en'),
    'The gallery changed in another window. Check the photos shown now and try again.',
  );
  // Any other failure, a 422 the gallery does not name included, gets the gallery's own fallback.
  for (const error of [rejected({ source: ['A scene needs a product request or marketing draft.'] }), { status: 404, message: 'Product image not found.' }, { status: 503 }, undefined]) {
    assert.equal(gallerySaveErrorMessage(error, [], 'ar'), 'تعذّر حفظ المعرض. حاول مجدداً.');
    assert.equal(gallerySaveErrorMessage(error, [], 'en'), 'Could not save the gallery. Try again.');
  }
});

test('setting the primary keeps every photo in place', () => {
  const next = setPrimaryImage([img('a', { isPrimary: true }), img('b'), img('c')], 'c');
  assert.deepEqual(view(next), ['a', 'b', 'c*']);
});

test('a photo marked for removal cannot become primary', () => {
  const list = [img('a', { isPrimary: true }), img('b', { reviewChange: 'removed' })];
  assert.deepEqual(view(setPrimaryImage(list, 'b')), ['a*', 'b-']);
});

test('moving a photo changes only the order, and the primary flag travels with it', () => {
  const list = [img('a', { isPrimary: true }), img('b'), img('c')];
  assert.deepEqual(view(moveImage(list, 0, 2)), ['b', 'c', 'a*']);
  assert.deepEqual(moveImage(list, 0, 2).map((image) => image.sortOrder), [0, 1, 2]);
  assert.deepEqual(view(moveImage(list, 2, 3)), ['a*', 'b', 'c']);
  assert.deepEqual(view(reorderImages(list, ['c', 'a', 'b'])), ['c', 'a*', 'b']);
  assert.deepEqual(view(reorderImages(list, ['c', 'a'])), ['a*', 'b', 'c']);
});

test('deleting the primary promotes the first remaining active photo by order', () => {
  const list = [img('a'), img('b', { reviewChange: 'removed' }), img('c', { isPrimary: true }), img('d')];
  const result = removeImage(list, 'c');
  assert.equal(result.blocked, false);
  assert.deepEqual(view(result.nextImages), ['a*', 'b-', 'd']);
  assert.equal(result.promotedImage.id, 'a');
});

test('deleting a non-primary photo keeps the primary', () => {
  const result = removeImage([img('a'), img('b', { isPrimary: true })], 'a');
  assert.deepEqual(view(result.nextImages), ['b*']);
  assert.equal(result.promotedImage, null);
});

test('the last active photo cannot be deleted', () => {
  const list = [img('a', { isPrimary: true }), img('b', { reviewChange: 'removed', keepOnRemove: true })];
  const result = removeImage(list, 'a');
  assert.equal(result.blocked, true);
  assert.equal(result.error.code, 'last-image');
  assert.deepEqual(view(result.nextImages), ['a*', 'b-']);
});

test('deleting a saved catalog photo in a proposal marks it for removal instead of dropping it', () => {
  const list = [img('a', { isPrimary: true, keepOnRemove: true }), img('b', { keepOnRemove: true }), img('n', { reviewChange: 'added' })];
  const result = removeImage(list, 'a');
  assert.deepEqual(view(result.nextImages), ['a-', 'b*', 'n']);
  const dropped = removeImage(result.nextImages, 'n');
  assert.deepEqual(view(dropped.nextImages), ['a-', 'b*']);
  const again = removeImage(result.nextImages, 'a');
  assert.equal(again.blocked, true);
  assert.equal(again.error.code, 'keep-existing');
});

test('keeping a photo restores it without changing the primary, unless no other photo is active', () => {
  const list = [img('a', { reviewChange: 'removed', keepOnRemove: true }), img('b', { isPrimary: true })];
  const result = restoreImageFromRemoval(list, 'a');
  assert.equal(result.blocked, false);
  assert.deepEqual(view(result.nextImages), ['a', 'b*']);
  assert.equal(result.nextImages[0].reviewChange, undefined);
});

test('keeping a photo is blocked when five photos are already active', () => {
  const list = [img('r', { reviewChange: 'removed', keepOnRemove: true }), img('1', { isPrimary: true }), img('2'), img('3'), img('4'), img('5')];
  const result = restoreImageFromRemoval(list, 'r');
  assert.equal(result.blocked, true);
  assert.equal(result.error.code, 'limit');
});

test('adding a marketing scene appends it once, never changes the primary and respects the limit', () => {
  const list = [img('a'), img('b', { isPrimary: true })];
  const scene = { id: 'scene-1', url: '/scene.png', source: 'marketing_scene' };
  const once = addSceneToImages(list, scene);
  assert.deepEqual(view(once.nextImages), ['a', 'b*', 'scene-1']);
  assert.equal(once.nextImages[2].source, 'marketing_scene');
  assert.equal(addSceneToImages(once.nextImages, scene).added, false);
  const full = [img('1', { isPrimary: true }), img('2'), img('3'), img('4'), img('5')];
  const blocked = addSceneToImages(full, scene);
  assert.equal(blocked.added, false);
  assert.equal(blocked.error.code, 'limit');
});

test('details display shows the primary first, then the others in staff order', () => {
  assert.deepEqual(orderedGalleryForDisplay([img('a'), img('b', { isPrimary: true }), img('c')]).map((image) => image.id), ['b', 'a', 'c']);
});

test('saved product gallery rows become editable photos in their sort order', () => {
  const rows = [
    { id: 7, image_url: '/storage/7.jpg', source: 'uploaded', is_primary: false, sort_order: 1 },
    { id: 4, image_url: '/storage/4.jpg', source: 'marketing_scene', is_primary: true, sort_order: 0 },
  ];
  assert.deepEqual(imagesFromProductGallery(rows).map((image) => [image.id, image.url, image.isPrimary, image.source, image.productImageId]), [
    ['4', '/storage/4.jpg', true, 'marketing_scene', 4],
    ['7', '/storage/7.jpg', false, 'uploaded', 7],
  ]);
});

test('a draft gallery submits its files in order with the primary index', () => {
  const { nextImages } = addFilesToImages([], [file('a.jpg'), file('b.jpg'), file('c.jpg')], { createUrl });
  const arranged = setPrimaryImage(moveImage(nextImages, 2, 0), nextImages[1].id);
  const submission = draftGallerySubmission(arranged);
  assert.deepEqual(submission.files.map((f) => f.name), ['c.jpg', 'a.jpg', 'b.jpg']);
  assert.equal(submission.primaryIndex, 2);
});

test('a draft gallery keeps a non-file marketing scene in its submission order', () => {
  const { nextImages } = addFilesToImages([], [file('a.jpg')], { createUrl });
  const withScene = addSceneToImages(nextImages, { id: 'scene', url: '/scene.png', source: 'marketing_scene', sceneToken: 'tok' }).nextImages;
  const arranged = setPrimaryImage(moveImage(withScene, 1, 0), 'scene');
  const submission = draftGallerySubmission(arranged);
  assert.deepEqual(submission.files.map((f) => f.name), ['a.jpg']);
  assert.equal(submission.primaryIndex, 0);
  assert.deepEqual(submission.entries.map((entry) => entry.kind), ['scene', 'file']);
  assert.equal(submission.entries[0].image.sceneToken, 'tok');
});

test('proposal entries load with change badges only when a saved gallery exists', () => {
  const entries = [
    { product_image_id: 4, image_url: '/4.jpg', is_primary: true, removed: false },
    { product_image_id: 5, image_url: '/5.jpg', is_primary: false, removed: true },
    { draft_image_id: 'd-1', image_url: '/d.jpg', is_primary: false, removed: false, status: 'added' },
  ];
  const images = proposalEntriesToImages(entries, { showChanges: true });
  assert.deepEqual(images.map((image) => [image.id, image.reviewChange ?? null, image.keepOnRemove]), [
    ['image-4', null, true], ['image-5', 'removed', true], ['draft-d-1', 'added', false],
  ]);
  assert.deepEqual(proposalEntriesToImages(entries.slice(2), { showChanges: false }).map((image) => image.reviewChange ?? null), [null]);
});

test('a proposal manifest keeps every saved photo, indexes new files and marks one active primary', () => {
  const base = proposalEntriesToImages([
    { product_image_id: 4, image_url: '/4.jpg', is_primary: true },
    { product_image_id: 5, image_url: '/5.jpg', is_primary: false },
  ], { showChanges: true });
  const added = addFilesToImages(base, [file('n1.jpg'), file('n2.jpg')], { createUrl, reviewChange: 'added' }).nextImages;
  const removed = removeImage(added, 'image-4').nextImages;
  const arranged = moveImage(removed, 3, 0);
  const submission = buildProposalSubmission(arranged, { baseFingerprint: 'fp', baseRevision: 2 });
  assert.deepEqual(submission.files.map((f) => f.name), ['n2.jpg', 'n1.jpg']);
  assert.deepEqual(submission.manifest, {
    base_fingerprint: 'fp',
    revision: 2,
    entries: [
      { new_image_index: 0, removed: false, is_primary: false },
      { product_image_id: 4, removed: true, is_primary: false },
      { product_image_id: 5, removed: false, is_primary: true },
      { new_image_index: 1, removed: false, is_primary: false },
    ],
  });
});

test('a proposal manifest leaves out images it cannot submit', () => {
  const list = [
    { id: 'image-4', url: '/4.jpg', productImageId: 4, isPrimary: true, keepOnRemove: true },
    { id: 'scene', url: '/scene.png', source: 'marketing_scene', isPrimary: false },
  ];
  const submission = buildProposalSubmission(list, { baseFingerprint: 'fp' });
  assert.deepEqual(submission.files, []);
  assert.deepEqual(submission.manifest.entries, [{ product_image_id: 4, removed: false, is_primary: true }]);
});

const fileOf = (name) => ({ name, size: 1000, type: 'image/png' });

test('an add-window scene joins the gallery last, never primary, and replaces an earlier scene', () => {
  const base = addFilesToImages([], [fileOf('a.png'), fileOf('b.png')], { createUrl: (file) => `blob:${file.name}` }).nextImages;
  const first = addDraftSceneToImages(base, draftSceneImage({ id: 'uuid-1', image_url: 'https://x/1' })).nextImages;
  assert.deepEqual(first.map((image) => image.source), ['uploaded', 'uploaded', 'marketing_scene']);
  assert.equal(first[2].isPrimary, false);
  assert.equal(gallerySceneDraftId(first), 'uuid-1');

  const second = addDraftSceneToImages(first, draftSceneImage({ id: 'uuid-2', image_url: 'https://x/2' })).nextImages;
  assert.equal(second.length, 3);
  assert.equal(gallerySceneDraftId(second), 'uuid-2');
});

test('an add-window scene counts toward the five-photo limit', () => {
  const files = ['1', '2', '3', '4', '5'].map((name) => fileOf(`${name}.png`));
  const full = addFilesToImages([], files, { createUrl: (file) => `blob:${file.name}` }).nextImages;
  const result = addDraftSceneToImages(full, draftSceneImage({ id: 'uuid-1', image_url: 'https://x/1' }));
  assert.equal(result.added, false);
  assert.equal(result.error.code, 'limit');
});

test('a direct addition sends files, the combined primary position and the scene position', () => {
  const base = addFilesToImages([], [fileOf('a.png'), fileOf('b.png')], { createUrl: (file) => `blob:${file.name}` }).nextImages;
  const withScene = addDraftSceneToImages(base, draftSceneImage({ id: 'uuid-1', image_url: 'https://x/1' })).nextImages;
  const arranged = setPrimaryImage(moveImage(withScene, 2, 1), withScene[2].id);
  const fields = directAddGalleryFields(draftGallerySubmission(arranged));
  assert.deepEqual(fields.map(([key, value]) => [key, typeof value === 'string' ? value : value.name]), [
    ['images[]', 'a.png'],
    ['images[]', 'b.png'],
    ['primary_index', '1'],
    ['scene_draft_id', 'uuid-1'],
    ['scene_index', '1'],
  ]);
});

test('a direct addition without a scene sends only files and the primary index', () => {
  const base = addFilesToImages([], [fileOf('a.png'), fileOf('b.png')], { createUrl: (file) => `blob:${file.name}` }).nextImages;
  const fields = directAddGalleryFields(draftGallerySubmission(setPrimaryImage(base, base[1].id)));
  assert.deepEqual(fields.map(([key]) => key), ['images[]', 'images[]', 'primary_index']);
  assert.equal(fields[2][1], '1');
});

test('a proposal submits an add-window scene as its draft image', () => {
  const base = addFilesToImages([], [fileOf('a.png')], { createUrl: (file) => `blob:${file.name}` }).nextImages;
  const withScene = addDraftSceneToImages(base, draftSceneImage({ id: 'uuid-1', image_url: 'https://x/1' })).nextImages;
  const { manifest, files } = buildProposalSubmission(withScene);
  assert.equal(files.length, 1);
  assert.deepEqual(manifest.entries[1], { draft_image_id: 'uuid-1', removed: false, is_primary: false });
});
