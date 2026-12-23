/** Whether a form holds something other than what it opened with. A field that `opened` lacks opened empty. */
export function draftChanged(draft, opened) {
  return Object.keys(draft).some((field) => (draft[field] ?? '') !== (opened[field] ?? ''));
}
