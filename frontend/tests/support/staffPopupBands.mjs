/**
 * The colours of the last open staff popup from top to bottom: title row, form and row of buttons, and the line
 * above the buttons. A see-through part shows the popup's own colour, and the orders desk marks its row of buttons
 * by class. The live model cannot judge a thin line or a shade, so the live tests measure them (#179, #404).
 * browser.evaluate sends this function as source text, so it must stay self-contained.
 */
export function popupBands() {
  const dialog = [...document.querySelectorAll('dialog[open], [role="dialog"]')]
    .filter((element) => element.checkVisibility()).at(-1);
  const colour = (element) => {
    for (let part = element; part && dialog.contains(part); part = part.parentElement) {
      const { backgroundColor } = getComputedStyle(part);
      if (backgroundColor !== 'rgba(0, 0, 0, 0)') return backgroundColor;
    }
    return 'see-through';
  };
  const band = dialog.querySelector('[data-staff-dialog-footer], .refusal-form > .od-actions');
  const { borderTopStyle, borderTopWidth } = getComputedStyle(band);
  return {
    bar: colour(dialog.querySelector('[data-staff-dialog-header]')),
    form: colour(band.previousElementSibling),
    band: colour(band),
    line: `${borderTopWidth} ${borderTopStyle}`,
  };
}

const LIGHT = 'rgb(253, 249, 244)';

/** A staff popup in light: one surface, with a thin line between the form and the buttons (#404). */
export const LIGHT_POPUP_BANDS = { bar: LIGHT, form: LIGHT, band: LIGHT, line: '1px solid' };
