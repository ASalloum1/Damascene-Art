// Both apps use MapLibre's real worker and controls. This style has no remote
// sources, glyphs or sprites, and the route covers the entire tile host.
export async function mockMapHost(browser, { fail = false } = {}) {
  await browser.route('https://tiles.openfreemap.org/**', (route) => {
    if (fail) return route.abort();
    const dark = new URL(route.request.url).pathname === '/styles/dark';
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        version: 8,
        sources: {},
        layers: [{
          id: 'background',
          type: 'background',
          paint: { 'background-color': dark ? '#252934' : '#eeeae1' },
        }],
      },
    });
  });
}
