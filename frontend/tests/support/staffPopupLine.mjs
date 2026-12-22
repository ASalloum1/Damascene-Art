/**
 * The gold line of the last open staff popup (ADR 0049): one 2px line in --staff-popup-trim on the
 * popup itself, so it follows the rounded corners, no frame on the sides or below, and no second
 * line painted by the title bar; the rounded corners clip the navy title bar, which starts right
 * under the line. browser.evaluate sends this function as source text, so it must stay
 * self-contained.
 */
export function popupLine() {
  const dialog = [...document.querySelectorAll('dialog[open], [role="dialog"]')]
    .filter((element) => element.checkVisibility()).at(-1);
  // Some title bars sit inside a form, not directly under the popup.
  const header = dialog.querySelector('[data-staff-dialog-header]');
  const probe = document.createElement('i');
  probe.style.color = 'var(--staff-popup-trim)';
  document.body.append(probe);
  const gold = getComputedStyle(probe).color;
  probe.remove();
  const box = getComputedStyle(dialog);
  const trim = header && getComputedStyle(header, '::before');
  const bar = header && getComputedStyle(header);
  // The navy bar is the header, or its ::before where that paints out into the popup's insets.
  const headerTop = header && header.getBoundingClientRect().top;
  // Chrome reports the declared top even when the layer is not positioned, so check that too.
  const barTop = !header || trim.content === 'none' ? headerTop
    : trim.position === 'absolute' ? headerTop + parseFloat(trim.top) : NaN;
  const lineBottom = dialog.getBoundingClientRect().top + parseFloat(box.borderTopWidth);
  // "+ 0" turns a rounded -0 into 0. A gap that cannot be measured comes back as text, because
  // browser.evaluate rejects NaN, so the soft check fails with the reason.
  const gap = Math.round((barTop - lineBottom) * 10) / 10 + 0;
  return {
    top: `${box.borderTopWidth} ${box.borderTopStyle} ${box.borderTopColor}`,
    expected: `2px solid ${gold}`,
    frame: [box.borderLeftWidth, box.borderRightWidth, box.borderBottomWidth],
    // A second line on the title bar itself or on its ::before. Chrome reports a cascaded border on
    // a pseudo-element without a box, so count only a drawn one.
    headerTrim: [
      bar && bar.borderTopWidth !== '0px' ? `bar ${bar.borderTopWidth} ${bar.borderTopColor}` : '',
      trim && trim.content !== 'none' && trim.borderTopWidth !== '0px' ? `::before ${trim.borderTopWidth} ${trim.borderTopColor}` : '',
    ].filter(Boolean).join(', ') || 'none',
    corners: { rounded: parseFloat(box.borderTopLeftRadius) > 0, clips: box.overflowY !== 'visible' },
    barGap: !header ? null
      : Number.isFinite(gap) ? gap : `not measurable: ::before position ${trim.position}, top ${trim.top}`,
  };
}
