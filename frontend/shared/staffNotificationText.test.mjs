import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { englishNotificationText, STAFF_NOTIFICATION_KINDS } from './staffNotificationText.mjs';

// The server's list of kinds, and the values each kind sends, are the source of truth.
const enumSource = readFileSync(new URL('../../backend/app/Support/StaffNotificationKind.php', import.meta.url), 'utf8');
const cases = Object.fromEntries([...enumSource.matchAll(/^ {4}case (\w+) = '(\w+)';$/gm)].map(([, name, kind]) => [name, kind]));
const serverValues = Object.fromEntries([...enumSource.matchAll(/^ {12}((?:self::\w+(?:, )?)+) => \[([^\]]*)\],$/gm)]
  .flatMap(([, names, values]) => [...names.matchAll(/self::(\w+)/g)]
    .map(([, name]) => [cases[name], [...values.matchAll(/'(\w+)'/g)].map(([, value]) => value)])));

const ARABIC = { title: 'عنوان', description: 'وصف' };
const n = text => `\u2068${text}\u2069`;
const c = text => `\u2066${text}\u2069`;
const transfer = { reference: 'TR-0007', product: 'Mosaic Mirror' };
const treasury = { actor: 'سارة', reference: 'TW-1', site: 'Bab Touma Branch' };

// [the values the server sends, the title, the description]
const EXPECTED = {
  new_order: [
    [{ order_number: 'DA-2043', customer: 'رامة علي', amount: '1234.50' }, `New order ${c('DA-2043')}`, `From ${n('رامة علي')} for $1,234.50.`],
    [{ order_number: 'DA-2043', customer: null, amount: '65.00' }, `New order ${c('DA-2043')}`, 'From a customer for $65.'],
  ],
  fulfillment_task: [
    [{ order_number: 'DA-2043', with_order: true }, `New order ${c('DA-2043')}`, 'You have a fulfillment task for this order, to send to the Online Store.'],
    [{ order_number: 'DA-2043', with_order: false }, `Fulfillment task for order ${c('DA-2043')}`, 'Assigned to your branch, to send to the Online Store.'],
  ],
  order_shortage: [
    [{ order_number: 'DA-2043', source: 'Bab Touma Branch', product: 'Mosaic Mirror', quantity: 2 }, `Shortage on order ${c('DA-2043')}`, `Missing at ${n('Bab Touma Branch')}: 2 pieces of ${n('Mosaic Mirror')}. Choose another source, or agree with the customer.`],
  ],
  refused_parcel: [
    [{ order_number: 'DA-2043' }, `Parcel refused at delivery ${c('DA-2043')}`, 'The courier will bring it back to your branch. Receive and inspect it in “Courier parcels”.'],
  ],
  product_request: [
    [{ type: 'modification', branch: 'Downtown', products: ['Copper Tray'] }, 'New edit request', `From ${n('Downtown')}: ${n('Copper Tray')}.`],
    [{ type: 'addition', branch: 'Downtown', products: [] }, 'New addition request', `From ${n('Downtown')}.`],
    [{ type: 'restock', branch: 'Downtown', products: ['Lamp', 'Bowl', 'Vase', 'Box', 'Fan'] }, 'New restock request', `From ${n('Downtown')}: ${n('Lamp')}, ${n('Bowl')}, ${n('Vase')} (+2).`],
  ],
  contact_message: [
    [{ subject: 'سؤال', customer: 'Rama Ali' }, 'New customer message', `About “${n('سؤال')}”, from ${n('Rama Ali')}.`],
    [{ subject: null, customer: null }, 'New customer message', 'Without a subject, from a customer.'],
  ],
  special_request: [
    [{ type: 'custom', number: 12, customer: 'Rama Ali', organization: null }, `New custom order ${c('#12')}`, `From ${n('Rama Ali')}.`],
    [{ type: 'restoration', number: 14, customer: 'Rama Ali', organization: null }, `New restoration request ${c('#14')}`, `From ${n('Rama Ali')}.`],
    [{ type: 'wholesale', number: 13, customer: null, organization: 'فندق الياسمين' }, `New wholesale request ${c('#13')}`, `From a customer: ${n('فندق الياسمين')}.`],
  ],
  low_stock: [
    [{ product: 'Copper Tray', quantity: 1 }, 'Low stock alert', `Remaining: 1 piece of “${n('Copper Tray')}”.`],
    [{ product: 'Copper Tray', quantity: 3 }, 'Low stock alert', `Remaining: 3 pieces of “${n('Copper Tray')}”.`],
  ],
  settlement_sent: [
    [{ reference: 'BS-0001', amount: '200.00', branch: 'Bab Touma Branch' }, `Settlement payment in transit ${c('BS-0001')}`, `The online manager sent $200 to ${n('Bab Touma Branch')}. Count the money and confirm what actually arrived.`],
  ],
  settlement_received: [
    [{ reference: 'BS-0001', amount: '180.00', branch: 'Bab Touma Branch', recipient: 'سامي' }, `Settlement payment received ${c('BS-0001')}`, `Receipt of $180 at ${n('Bab Touma Branch')} was confirmed by ${n('سامي')}.`],
    [{ reference: 'BS-0001', amount: '180.00', branch: 'Bab Touma Branch', recipient: null }, `Settlement payment received ${c('BS-0001')}`, `Receipt of $180 at ${n('Bab Touma Branch')} was confirmed by the store manager.`],
  ],
  settlement_short: [
    [{ reference: 'BS-0001', branch: 'Bab Touma Branch', sent: '200.00', received: '187.50', missing: '12.50' }, `Settlement payment shortage ${c('BS-0001')}`, `The Online Store sent $200 to ${n('Bab Touma Branch')} and only $187.50 arrived. The difference of $12.50 is under review.`],
  ],
  transfer_shipped: [
    [{ title: 'incoming', ...transfer, quantity: 3 }, `Incoming transfer ${c('TR-0007')}`, `Sent to you: ${n('Mosaic Mirror')}, 3 pieces. Open it to confirm what you actually counted.`],
  ],
  transfer_received: [
    [{ title: 'incoming', ...transfer, received: 1, quantity: 1 }, `Incoming transfer ${c('TR-0007')}`, `Receipt of ${n('Mosaic Mirror')} is complete: 1 of 1 arrived.`],
  ],
  transfer_received_short: [
    [{ title: 'incoming', ...transfer, received: 1, remaining: 2 }, `Incoming transfer ${c('TR-0007')}`, `Receipt recorded: 1 piece of ${n('Mosaic Mirror')}. Still reserved and under review: 2 pieces.`],
  ],
  transfer_short: [
    [{ title: 'shortage', ...transfer, quantity: 3, received: 1, remaining: 2 }, `Transfer shortage ${c('TR-0007')}`, `Sent: 3 pieces of ${n('Mosaic Mirror')}. Received: 1. Under review: 2 pieces.`],
  ],
  transfer_found_reported: [
    [{ title: 'shortage', ...transfer, found: 2 }, `Transfer shortage ${c('TR-0007')}`, `You reported finding 2 pieces of ${n('Mosaic Mirror')}. Waiting for the Stores Manager’s approval.`],
  ],
  transfer_found_to_approve: [
    [{ title: 'follow_up', ...transfer, found: 1, sender: 'Bab Touma Branch', order_number: null }, `Transfer shortage follow-up ${c('TR-0007')}`, `The sender at ${n('Bab Touma Branch')} reported finding 1 piece of ${n('Mosaic Mirror')}. Approving it returns this quantity to their available stock.`],
    [{ title: 'follow_up', ...transfer, found: 1, sender: 'Bab Touma Branch', order_number: 'DA-2043' }, `Transfer shortage follow-up ${c('TR-0007')}`, `The sender at ${n('Bab Touma Branch')} reported finding 1 piece of ${n('Mosaic Mirror')} for order ${c('DA-2043')}. Waiting for your approval.`],
  ],
  transfer_never_left: [
    [{ title: 'shortage', ...transfer, sender: 'Bab Touma Branch', remaining: 2, order_number: 'DA-2043' }, `Transfer shortage ${c('TR-0007')}`, `Missing at ${n('Bab Touma Branch')}: 2 pieces of ${n('Mosaic Mirror')} for order ${c('DA-2043')}. Reserved and under review.`],
  ],
  transfer_never_left_resolved: [
    [{ title: 'follow_up', ...transfer, found: 2, lost: 1, order_number: 'DA-2043' }, `Transfer shortage follow-up ${c('TR-0007')}`, `The follow-up is closed. ${n('Mosaic Mirror')} for order ${c('DA-2043')}: 2 found, 1 lost.`],
  ],
  transfer_resolved: [
    [{ title: 'follow_up', reference: 'TR-0007', quantity: 3, received: 1 }, `Transfer shortage follow-up ${c('TR-0007')}`, 'The follow-up is closed: 3 pieces sent, 1 received. The rest was settled by the result of the review.'],
  ],
  transfer_cancelled: [
    [{ title: 'cancelled', ...transfer, quantity: 1 }, `Transfer cancelled ${c('TR-0007')}`, `Before it was sent: ${n('Mosaic Mirror')}, 1 piece. No stock moved.`],
  ],
  cash_count_variance: [
    [{ count: 12, amount: '-12.50', site: 'Online Store' }, 'Cash count difference', `At ${n('Online Store')}: −$12.50, in count no. 12.`],
  ],
  variance_adjustment: [
    [{ ...treasury, amount: '30.00', balance: '1030.00', reason: 'نقد في الدرج' }, 'Treasury variance adjustment', `At ${n('Bab Touma Branch')}: +$30, recorded by ${n('سارة')}. Book balance after it: $1,030. Reference ${c('TW-1')}. Reason: ${n('نقد في الدرج')}`],
  ],
  treasury_reversal: [
    [{ ...treasury, original_reference: 'SF-9', amount: '-65.00', balance: '0.00', reason: 'Entered twice' }, 'Management treasury movement reversed', `At ${n('Bab Touma Branch')}: −$65, recorded by ${n('سارة')}. Movement ${c('SF-9')}, reversal ${c('TW-1')}. Book balance after it: $0. Reason: ${n('Entered twice')}`],
  ],
  treasury_withdrawal: [
    [{ ...treasury, amount: '970.00', balance: '30.01', note: 'نهاية اليوم' }, 'Withdrawal to the management treasury', `From ${n('Bab Touma Branch')}: $970, recorded by ${n('سارة')}. Remaining book balance: $30.01. Reference ${c('TW-1')}. ${n('نهاية اليوم')}`],
  ],
  treasury_funding: [
    [{ ...treasury, actor: null, amount: '65.00', balance: '65.00', note: null }, 'Funding from the management treasury', `To ${n('Bab Touma Branch')}: $65, recorded by the Stores Manager. Book balance after it: $65. Reference ${c('TW-1')}.`],
  ],
  support_message: [
    [{ event: 'created', customer: 'سلمى', preview: 'متى يصل طلبي؟' }, `New support conversation from ${n('سلمى')}`, 'متى يصل طلبي؟'],
    [{ event: 'reopened', customer: 'سلمى', preview: 'Hello again' }, `Support conversation reopened by ${n('سلمى')}`, 'Hello again'],
    [{ event: 'customer_replied', customer: 'سلمى', preview: null }, `New support reply from ${n('سلمى')}`, 'Sent an image in a support conversation.'],
  ],
  internal_message: [
    [{ sender: 'سامي', preview: 'الدفعة جاهزة' }, `Internal message from ${n('سامي')}`, 'الدفعة جاهزة'],
    [{ sender: 'سامي', preview: null }, `Internal message from ${n('سامي')}`, 'Sent an image in an internal conversation.'],
  ],
};

test('the server list is read whole', () => {
  assert.ok(Object.keys(cases).length >= 25);
  assert.deepEqual(Object.keys(serverValues).sort(), Object.values(cases).sort());
});

test('every kind the server can write has an English sentence, and no sentence waits for a kind that is gone', () => {
  const kinds = Object.values(cases).sort();
  assert.deepEqual([...STAFF_NOTIFICATION_KINDS].sort(), kinds);
  assert.deepEqual(Object.keys(EXPECTED).sort(), kinds);
});

for (const [kind, examples] of Object.entries(EXPECTED)) {
  test(`the English text of ${kind}`, (t) => {
    const log = t.mock.method(console, 'error', () => {});
    for (const [values, title, description] of examples) {
      // The example is what the server really sends, so a sentence cannot lean on a value that never comes.
      assert.deepEqual(Object.keys(values).sort(), [...serverValues[kind]].sort());
      const text = englishNotificationText({ ...ARABIC, translation: { key: kind, ...values } });
      assert.deepEqual(text, { title, description });
      // The screen takes a text's direction from its first letter; only a quoted message may start in Arabic.
      assert.match(text.title, /^[A-Z]/);
      if (!('preview' in values)) assert.match(text.description, /^[A-Z]/);
      // They stand side by side, so the description does not say the title or its number again (#404).
      assert.ok(!text.description.includes(text.title));
      for (const [number] of text.title.matchAll(/\u2066[^\u2069]+\u2069/g)) assert.ok(!text.description.includes(number));
    }
    assert.equal(log.mock.callCount(), 0);
  });
}

test('a row without values keeps its Arabic text', () => {
  for (const translation of [undefined, null, {}, { key: 'removed_kind' }, { key: 'toString' }]) {
    assert.deepEqual(englishNotificationText({ ...ARABIC, translation }), ARABIC);
  }
});

test('a row with a value missing or unknown keeps its Arabic text and says why in the log', (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const rows = [
    { key: 'low_stock', product: 'Copper Tray' },
    { key: 'product_request', type: 'swap', branch: 'Downtown', products: [] },
    { key: 'product_request', type: 'addition', branch: 'Downtown', products: null },
  ];
  for (const translation of rows) assert.deepEqual(englishNotificationText({ ...ARABIC, translation }), ARABIC);
  assert.equal(log.mock.callCount(), rows.length);
  assert.match(log.mock.calls[0].arguments[1].message, /quantity/);
});
