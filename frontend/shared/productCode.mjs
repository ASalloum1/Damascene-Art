// Shown product code (#86): the number of Product::qrCodeForId without its QR- prefix.
// Searches match against `QR-${productCode(id)}`, which also covers the short form.
export const productCode = (id) => `DA-${String(id).padStart(3, '0')}`;
