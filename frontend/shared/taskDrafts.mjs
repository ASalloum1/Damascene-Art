/**
 * What staff typed in the home's tasks, kept by task id while a task is folded: `{ [task.id]: { [field]: text } }`.
 * A field is here only while it differs from what the server says, so an untouched one follows a live refresh.
 */
function serverText(task, field) {
  const payload = task.action_payload || {};
  if (field === 'cash') return String(payload.outstanding_amount || payload.available_amount || payload.sent_amount || '0');
  if (field === 'quantity') return String(payload.sent_quantity || payload.quantity || '1');
  return '';
}

export function taskField(drafts, task, field) {
  return drafts[task.id]?.[field] ?? serverText(task, field);
}

export function typeInTask(drafts, task, field, text) {
  const typed = { ...drafts[task.id], [field]: text };
  if (text === serverText(task, field)) delete typed[field];
  return { ...drafts, [task.id]: typed };
}

export function forgetTask(drafts, id) {
  const rest = { ...drafts };
  delete rest[id];
  return rest;
}

export function isTaskEdited(drafts, task) {
  return Object.keys(drafts[task.id] ?? {}).length > 0;
}
