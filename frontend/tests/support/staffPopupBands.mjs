/**
 * The colours of the last open staff popup from top to bottom: title bar, form and buttons band. A
 * see-through part shows the popup's own colour, and the orders desk marks its band by class. The live
 * model calls a white band cream, so the live tests measure it (#179). browser.evaluate sends this
 * function as source text, so it must stay self-contained.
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
  return {
    bar: colour(dialog.querySelector('[data-staff-dialog-header]')),
    form: colour(band?.previousElementSibling),
    band: colour(band),
  };
}

/** The navy title bar and the cream buttons band of a staff popup in light. The form is lighter than the band. */
export const LIGHT_POPUP_BANDS = { bar: 'rgb(26, 31, 58)', band: 'rgb(255, 248, 240)' };
