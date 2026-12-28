/**
 * The head of the last open staff popup (#404): it stands on the popup's own surface, with no coloured bar, no
 * line along the top and no frame, and the rounded corners clip what is inside. browser.evaluate sends this
 * function as source text, so it must stay self-contained.
 */
export function popupHead() {
  const dialog = [...document.querySelectorAll('dialog[open], [role="dialog"]')]
    .filter((element) => element.checkVisibility()).at(-1);
  // Some heads sit inside a form, not directly under the popup.
  const header = dialog.querySelector('[data-staff-dialog-header]');
  const box = getComputedStyle(dialog);
  const drawn = (element, pseudo) => {
    const style = getComputedStyle(element, pseudo);
    if (pseudo && style.content === 'none') return [];
    return [
      style.backgroundColor === 'rgba(0, 0, 0, 0)' || style.backgroundColor === box.backgroundColor ? '' : `painted ${style.backgroundColor}`,
      style.borderTopWidth === '0px' ? '' : `line ${style.borderTopWidth} ${style.borderTopColor}`,
    ].filter(Boolean);
  };
  return {
    line: box.borderTopWidth,
    frame: [box.borderLeftWidth, box.borderRightWidth, box.borderBottomWidth],
    head: header ? [...drawn(header), ...drawn(header, '::before')].join(', ') || 'plain' : 'no head',
    corners: { rounded: parseFloat(box.borderTopLeftRadius) > 0, clips: box.overflowY !== 'visible' },
  };
}
