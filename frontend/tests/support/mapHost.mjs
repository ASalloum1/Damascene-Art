// Both apps use MapLibre's real worker and controls. This style has no remote
// glyphs or sprites, and the route covers the entire tile host. With `tiles`,
// the style also draws an empty vector source named like OpenFreeMap's; set
// `tiles.down` to abort its tile requests, which counts them in `tiles.aborted`.
export async function mockMapHost(browser, { fail = false, tiles = null } = {}) {
  const cors = { 'Access-Control-Allow-Origin': '*' };
  await browser.route('https://tiles.openfreemap.org/**', (route) => {
    if (fail) return route.abort();
    const { pathname } = new URL(route.request.url);
    if (pathname.startsWith('/test-tiles/')) {
      if (!tiles?.down) return route.fulfill({ headers: cors, contentType: 'application/x-protobuf', body: '' });
      tiles.aborted = (tiles.aborted ?? 0) + 1;
      return route.abort();
    }
    const dark = pathname === '/styles/dark';
    const layers = [{
      id: 'background',
      type: 'background',
      paint: { 'background-color': dark ? '#252934' : '#eeeae1' },
    }];
    if (tiles) {
      layers.push({ id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': '#9ec7e0' } });
    }
    return route.fulfill({
      headers: cors,
      json: {
        version: 8,
        sources: tiles ? {
          openmaptiles: { type: 'vector', tiles: ['https://tiles.openfreemap.org/test-tiles/{z}/{x}/{y}.pbf'], maxzoom: 14 },
        } : {},
        layers,
      },
    });
  });
}
