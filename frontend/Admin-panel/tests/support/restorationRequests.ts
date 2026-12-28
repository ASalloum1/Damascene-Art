import { readFileSync } from 'node:fs';
import { credentials } from 'e2e';
import { laravelMaxBytes, realSizePhoto } from '../../../tests/support/realSizePhoto.mjs';
import { signInCustomer } from './customerApi.ts';

type CustomerApi = Awaited<ReturnType<typeof signInCustomer>>;

// One customer sign-in for a whole file: the login limiter counts every sign-in.
let session: Promise<CustomerApi> | undefined;
export function customerApi(baseUrl: string | undefined) {
  if (!baseUrl) throw new Error('Admin app base URL is unavailable.');
  session ??= signInCustomer(baseUrl, credentials.user('customer').username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');
  return session;
}

async function created(response: Response) {
  if (response.status !== 201) throw new Error(`The store did not take the restoration request (${response.status}): ${(await response.text()).slice(0, 300)}`);
  return (await response.json()).data.special_order.id as number;
}

/**
 * Sends one of the customer's finished restorations (E2ERestorationsSeeder) to the store and returns the
 * request's id. A restoration goes to the store once, so each call takes the next one that did not go yet.
 */
export async function sendRestoration(api: CustomerApi, { withProposal, note }: { withProposal: boolean, note?: string }) {
  const { restorations } = (await (await api('/api/customers/restorations')).json()).data;
  const unsent = restorations.find((item: { status: string, request_id: number | null }) => (
    item.request_id === null && item.status === (withProposal ? 'ready' : 'failed')
  ));
  if (!unsent) throw new Error(`E2ERestorationsSeeder left no unsent restoration ${withProposal ? 'with' : 'without'} a proposal.`);
  return created(await api('/api/customers/restoration-requests', { method: 'POST', body: JSON.stringify({ restoration_id: unsent.id, note }) }));
}

/**
 * Sends a photo of the largest size the server accepts, with the damage in words, from a customer who did not
 * paint it. The test file registers `afterEach(removeRealSizePhotos)`.
 */
export async function sendPhotoAndWords(api: CustomerApi, note: string) {
  const photo = realSizePhoto('tests/fixtures/gallery-landscape.png', 'broken-box.png', laravelMaxBytes(10240));
  const body = new FormData();
  body.set('photo', new Blob([readFileSync(photo)], { type: 'image/png' }), 'broken-box.png');
  body.set('note', note);
  body.set('request_key', crypto.randomUUID());
  return created(await api('/api/customers/restoration-requests', { method: 'POST', body }));
}

/** The names of the pictures of the open request, once every one of them has loaded. */
export async function loadedPictures(browser): Promise<string[]> {
  return browser.evaluate(async () => {
    const figures = () => [...document.querySelectorAll('[data-testid="request-panel"] figure')];
    const ready = (figure: Element) => {
      const image = figure.querySelector('img');
      return Boolean(image?.complete && image.naturalWidth > 0);
    };
    const deadline = performance.now() + 15_000;
    while (performance.now() < deadline && !(figures().length && figures().every(ready))) {
      await new Promise((resolve) => { setTimeout(resolve, 100); });
    }
    return figures().map((figure) => `${figure.querySelector('figcaption')?.textContent}${ready(figure) ? '' : ' (not loaded)'}`);
  });
}

/**
 * What each picture of the seeded box (MakesRestorations) shows where its mosaic is missing, by its name on the
 * page: `bare` wood, bare wood with the `outlined` damage, or the `whole` pattern.
 */
export async function damageShown(browser): Promise<Record<string, string>> {
  return browser.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid="request-panel"] figure')].map((figure) => {
    const image = figure.querySelector('img')!;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let line = 0;
    for (let at = 0; at < data.length; at += 4) {
      if (data[at] > 200 && data[at + 1] < 70 && data[at + 2] < 70) line += 1;
    }
    // Everywhere inside the missing piece: the bare wood is one colour, the pattern has light shell in it.
    let shell = 0;
    for (let y = 0.26; y < 0.38; y += 0.005) {
      for (let x = 0.66; x < 0.76; x += 0.005) {
        const at = (Math.round(y * canvas.height) * canvas.width + Math.round(x * canvas.width)) * 4;
        if (data[at] > 200 && data[at + 2] > 170) shell += 1;
      }
    }
    return [figure.querySelector('figcaption')!.textContent, shell > 0 ? 'whole' : line > 1000 ? 'outlined' : 'bare'];
  })));
}
