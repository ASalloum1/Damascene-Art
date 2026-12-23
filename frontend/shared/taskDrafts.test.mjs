import assert from 'node:assert/strict';
import test from 'node:test';
import { forgetTask, isTaskEdited, taskField, typeInTask } from './taskDrafts.mjs';

const receipt = { id: 'settlement-7', action_payload: { outstanding_amount: '120.00', sent_amount: '200.00' } };
const transfer = { id: 'transfer-7', action_payload: { sent_quantity: 4 } };

test('an untouched task shows what the server says now, and nothing asks about it', () => {
  assert.equal(taskField({}, receipt, 'cash'), '120.00');
  assert.equal(taskField({}, transfer, 'quantity'), '4');
  assert.equal(taskField({}, transfer, 'reason'), '');
  assert.equal(taskField({}, { id: 'bare' }, 'cash'), '0');
  assert.equal(isTaskEdited({}, receipt), false);
  assert.equal(taskField({}, { ...receipt, action_payload: { outstanding_amount: '80.00' } }, 'cash'), '80.00');
});

test('typed text stays with its own task when a live refresh changes the amount', () => {
  const drafts = typeInTask({}, receipt, 'cash', '100');
  const refreshed = { ...receipt, action_payload: { outstanding_amount: '80.00' } };
  assert.equal(taskField(drafts, refreshed, 'cash'), '100');
  assert.equal(isTaskEdited(drafts, refreshed), true);
  assert.equal(isTaskEdited(drafts, transfer), false);
});

test('a value put back is not a draft, also after the server value changes', () => {
  let drafts = typeInTask({}, receipt, 'cash', '100');
  drafts = typeInTask(drafts, receipt, 'cash', '120.00');
  assert.equal(isTaskEdited(drafts, receipt), false);
  const refreshed = { ...receipt, action_payload: { outstanding_amount: '80.00' } };
  assert.equal(isTaskEdited(drafts, refreshed), false);
  assert.equal(taskField(drafts, refreshed, 'cash'), '80.00');
});

test('an emptied amount is a change, and an emptied reason is not', () => {
  assert.equal(taskField(typeInTask({}, receipt, 'cash', ''), receipt, 'cash'), '');
  assert.equal(isTaskEdited(typeInTask({}, receipt, 'cash', ''), receipt), true);
  assert.equal(isTaskEdited(typeInTask(typeInTask({}, receipt, 'reason', 'lost'), receipt, 'reason', ''), receipt), false);
});

test('a finished task forgets its text and leaves the other tasks alone', () => {
  let drafts = typeInTask({}, receipt, 'cash', '100');
  drafts = typeInTask(drafts, transfer, 'quantity', '3');
  drafts = forgetTask(drafts, receipt.id);
  assert.equal(isTaskEdited(drafts, receipt), false);
  assert.equal(taskField(drafts, transfer, 'quantity'), '3');
});
