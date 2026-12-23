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
    const banner = screen.getByRole('banner');
    await banner.getByText(title, { visible: true }).boundingBox();
    for (const width of [360, 390, 430]) {
      await browser.setViewport({ width, height: 844 });
      const sizes = await browser.evaluate(async () => {
        await document.fonts.ready;
        const header = document.querySelector('header');
        const label = header.querySelector(':scope > div:not(:has(nav)) > strong');
        const buttons = [...header.querySelectorAll('button')].filter(button => button.getClientRects().length);
        return {
          height: header.offsetHeight,
          width: header.scrollWidth,
          font: getComputedStyle(label).fontSize,
          titleWidth: label.clientWidth,
          overflow: getComputedStyle(label).textOverflow,
          buttons: buttons.map(button => [button.offsetWidth, button.offsetHeight]),
          contentBottom: Math.round(document.querySelector('main').getBoundingClientRect().bottom),
          screenBottom: window.innerHeight,
        };
      });
      assert.equal(sizes.height, 64);
      assert.equal(sizes.width, width);
      assert.equal(sizes.font, '16px');
      assert.ok(sizes.titleWidth >= 160);
      assert.equal(sizes.overflow, 'ellipsis');
      assert.equal(sizes.buttons.length, 3);
      for (const [w, h] of sizes.buttons) assert.ok(w >= 44 && h >= 44);
      // The page content reaches the bottom of the screen, with no empty band under it.
      assert.equal(sizes.contentBottom, sizes.screenBottom);
    }
  }
}
