// Some seeded product pictures have words drawn in them, cut off by the card's frame, and the live model
// reads them as the card's own text. A question about the cards themselves shows this plain picture on each.
const PLAIN = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="100%" height="100%" fill="#b48c3c"/></svg>',
)}`;

export async function showPlainPictures(browser) {
  const changed = await browser.evaluate(async (plain: string) => {
    const pictures = [...document.querySelectorAll<HTMLImageElement>('main .card-item img')];
    pictures.forEach((picture) => { picture.srcset = ''; picture.src = plain; });
    await Promise.all(pictures.map((picture) => picture.decode()));
    return pictures.length;
  }, PLAIN);
  if (changed === 0) throw new Error('showPlainPictures found no product picture');
}
