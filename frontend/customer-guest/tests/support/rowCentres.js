// #252 round 5: the optical vertical centres of the visual-search result rows, in px from the
// top of the viewport. One line of text is measured at the middle of its capital (digit)
// height above its own baseline; the rows' two-line name block (category over name) from its
// first line's capital top to its last line's baseline; the bar and the arrow at the middle
// of their drawn shapes. Runs in the page.
export function rowCentres() {
  const round = (n) => Math.round(n * 10) / 10;
  const capLine = (el) => {
    if (!el) return null;
    const style = getComputedStyle(el);
    const context = document.createElement('canvas').getContext('2d');
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const cap = context.measureText('H').actualBoundingBoxAscent;
    const marker = document.createElement('span');
    marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    el.append(marker);
    const baseline = marker.getBoundingClientRect().top;
    marker.remove();
    return { baseline, capTop: baseline - cap };
  };
  const capCentre = (el) => {
    const line = capLine(el);
    return line && round((line.capTop + line.baseline) / 2);
  };
  const boxCentre = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return round(r.top + r.height / 2);
  };
  const shapeCentre = (svg) => {
    if (!svg) return null;
    const parts = [...svg.querySelectorAll('path, line, polyline')].map((p) => p.getBoundingClientRect());
    const top = Math.min(...parts.map((r) => r.top));
    const bottom = Math.max(...parts.map((r) => r.bottom));
    return round((top + bottom) / 2);
  };
  const pill = document.querySelector('[class*="bestCaption"]');
  const row = document.querySelector('[class*="rowOpen"]');
  const nameBlock = (scope) => {
    const name = capLine(scope.querySelector('[class*="rowName"]'));
    const category = capLine(scope.querySelector('[class*="rowCategory"]')) ?? name;
    return name && round((category.capTop + name.baseline) / 2);
  };
  return {
    pill: pill && {
      name: capCentre(pill.querySelector('[class*="bestName"]')),
      percent: capCentre(pill.querySelector('[class*="meterValue"]')),
      bar: boxCentre(pill.querySelector('[class*="meterTrack"]')),
      price: capCentre(pill.querySelector('[class*="bestPrice"]')),
      arrow: shapeCentre(pill.querySelector('[class*="bestArrow"] svg')),
    },
    row: row && {
      name: nameBlock(row),
      percent: capCentre(row.querySelector('[class*="meterValue"]')),
      bar: boxCentre(row.querySelector('[class*="meterTrack"]')),
      price: capCentre(row.querySelector('[class*="rowPrice"]')),
      arrow: shapeCentre(row.querySelector('svg[class*="chevron"]')),
    },
  };
}
