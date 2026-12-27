// React marks the refused fields, and turns the disabled ones back on, a little after the handler
// ends: usually by the next frame, sometimes a few later when the answer came from the server. A form that a question
// covered cannot take the focus before it shows again, and its button gets it back then: so it is looked at once more.
const FRAMES = 10;

/**
 * After a failed submit: moves the focus to the first field marked `aria-invalid="true"`, which also
 * reads its linked error text aloud. Call it right after setting the errors.
 *
 * @param {{ current: Element | null }} form — ref to the form, or to anything around the fields
 */
export function focusFirstInvalid(form, frames = FRAMES) {
  requestAnimationFrame(() => {
    const field = form.current?.querySelector('[aria-invalid="true"]:not(:disabled)');
    if (field && document.activeElement === field) return;
    field?.focus();
    if (form.current && frames > 1) focusFirstInvalid(form, frames - 1);
  });
}
