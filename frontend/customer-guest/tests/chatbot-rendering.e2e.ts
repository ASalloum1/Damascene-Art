import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// `Answer` is what the window of the assistant draws each reply with. That the reply being written is marked busy is in chatbot.e2e.ts.
test('streaming a reply does not rerender unchanged earlier chatbot replies', async ({ app, browser, screen }) => {
  const updates = 12;
  await app.open('/tests/fixtures/chatbot-render-regression.html');
  await expect(screen.getByRole('link', 'https://example.com/product/1')).toBeVisible();
  await expect(screen.getByRole('button', 'Reveal next reply glyph')).toBeVisible();

  const start = await browser.evaluate(() => {
    const profiles = (window as typeof window & {
      chatbotAnswerRenderDurations: { older: number[]; streaming: number[] };
    }).chatbotAnswerRenderDurations;
    return { older: profiles.older.length, streaming: profiles.streaming.length };
  });

  for (let index = 1; index <= updates; index += 1) {
    await screen.getByRole('button', 'Reveal next reply glyph').tap();
    await expect(screen.getByText('م'.repeat(index))).toBeVisible();
  }

  const profile = await browser.evaluate(() => {
    const durations = (window as typeof window & {
      chatbotAnswerRenderDurations: { older: number[]; streaming: number[] };
    }).chatbotAnswerRenderDurations;
    return {
      older: durations.older,
      streaming: durations.streaming,
    };
  });

  const olderUpdates = profile.older.slice(start.older);
  const streamingUpdates = profile.streaming.slice(start.streaming);
  expect(olderUpdates).toHaveLength(updates);
  expect(streamingUpdates).toHaveLength(updates);
  expect(await browser.evaluate(() => document.querySelectorAll('a[href="https://example.com/product/1"]').length)).toBe(1);

  const olderWork = olderUpdates.reduce((total, duration) => total + duration, 0);
  const streamingWork = streamingUpdates.reduce((total, duration) => total + duration, 0);
  expect(streamingWork).toBeGreaterThan(0);
  expect(olderWork).toBeLessThan(streamingWork * 0.5);
});
