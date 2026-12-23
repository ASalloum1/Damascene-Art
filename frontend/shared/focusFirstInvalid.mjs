/**
 * After a failed submit: moves the focus to the first field marked `aria-invalid="true"`, which also
 * reads its linked error text aloud. Call it right after setting the errors.
 *
 * It waits for the next frame, because React marks the fields, and turns a disabled one back on,
 * only after the handler ends. After an `await`, set the errors inside `flushSync`: React may draw
 * them later than the next frame.
 *
 * @param {{ current: Element | null }} form — ref to the form, or to anything around the fields
 */
export function focusFirstInvalid(form) {
  requestAnimationFrame(() => form.current?.querySelector('[aria-invalid="true"]')?.focus());
}
