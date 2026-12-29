import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';

type Watched = Window & { liveChannels?: string[] };

/** Notes every channel of the live connection that has answered. Call it before the page is opened. */
export function watchChannels(browser: Browser) {
  return browser.addInitScript(() => {
    if (location.origin === 'null') return;
    const answered: string[] = [];
    (window as Watched).liveChannels = answered;
    window.WebSocket = class extends WebSocket {
      constructor(address: string | URL, protocols?: string | string[]) {
        super(address, protocols);
        this.addEventListener('message', ({ data }) => {
          if (typeof data !== 'string' || !data.includes('subscription_succeeded')) return;
          answered.push((JSON.parse(data) as { channel: string }).channel);
        });
      }
    };
  });
}

/** Resolves once the page hears the channel whose name starts with `prefix`, so that nothing sent after this is missed. */
export async function hearsChannel(browser: Browser, prefix: string) {
  await expect.poll(() => browser.evaluate((wanted: string) => ((window as Watched).liveChannels ?? []).some((name) => name.startsWith(wanted)), prefix), {
    timeout: 15_000, message: `the page never heard ${prefix}`,
  }).toBe(true);
}
