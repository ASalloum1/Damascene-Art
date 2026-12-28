import assert from 'node:assert/strict';

export async function checkPhoneHeader({ app, browser, screen }, path, titles) {
  await app.open(path);
  for (const [language, title] of Object.entries(titles)) {
    await browser.evaluate(lang => {
      localStorage.setItem('damascene.auth.staff.language.v1', lang);
      localStorage.setItem('damascene.auth.staff.theme.v1', lang === 'ar' ? 'light' : 'dark');
    }, language);
    await browser.setViewport({ width: 360, height: 844 });
    await browser.reload();
    await screen.getByRole('heading', title, { level: 1 }).boundingBox();
    for (const width of [360, 390, 430]) {
      await browser.setViewport({ width, height: 844 });
      const sizes = await browser.evaluate(async () => {
        await document.fonts.ready;
        const header = document.querySelector('header');
        const label = document.querySelector('main h1');
        const buttons = [...header.querySelectorAll('button')].filter(button => button.getClientRects().length);
        return {
          height: header.offsetHeight,
          width: header.scrollWidth,
          font: getComputedStyle(label).fontSize,
          titleWidth: label.clientWidth,
          titleFits: label.scrollWidth <= label.clientWidth,
          overflow: getComputedStyle(label).textOverflow,
          buttons: buttons.map(button => [button.offsetWidth, button.offsetHeight]),
          contentBottom: Math.round(document.querySelector('#main-content').getBoundingClientRect().bottom),
          screenBottom: window.innerHeight,
        };
      });
      assert.equal(sizes.height, 64);
      assert.equal(sizes.width, width);
      assert.equal(sizes.font, '18px');
      // A short name is only as wide as its words; a long one keeps at least 160px before it is cut (#404).
      assert.ok(sizes.titleFits || sizes.titleWidth >= 160);
      assert.equal(sizes.overflow, 'ellipsis');
      // The menu, the quick search, the notifications and the account (#404).
      assert.equal(sizes.buttons.length, 4);
      for (const [w, h] of sizes.buttons) assert.ok(w >= 44 && h >= 44);
      // The page content reaches the bottom of the screen, with no empty band under it.
      assert.equal(sizes.contentBottom, sizes.screenBottom);
    }
  }
}
