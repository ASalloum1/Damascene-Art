// What the live AI round feeds the services (#146). Paths are relative to the owner's photo
// folder (DAMASCENE_OWNER_PHOTOS) or scene-input folder (DAMASCENE_SCENE_INPUTS); the photos
// themselves stay outside the repository.

// One photo held out of the index for five multi-photo products, as approved for #117
// (2026-12-07): a search with it is a customer's other photo of an indexed product.
export const HELD_OUT_PHOTOS = [
  { path: 'صندوق 1/scene-souq-logo.png', product: 'صندوق 1' },
  { path: 'صندوق 2/scene-rooftop-logo.png', product: 'صندوق 2' },
  { path: 'علبة محارم 1/IMG_0235.WEBP', product: 'علبة محارم 1' },
  { path: 'علبة محارم 2/IMG_0239.WEBP', product: 'علبة محارم 2' },
  { path: 'مراية صدف 1/IMG_0327.jpg', product: 'مراية صدف 1' },
];

// The owner's two scene photos, kept apart from the catalog photos (#93, #119).
export const SCENE_INPUTS = {
  customerEdit: 'box-shell-flowers.jpg',
  branchRequest: 'clutch-mosaic-shell.jpg',
};
