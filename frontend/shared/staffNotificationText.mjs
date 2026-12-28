// The English text of a staff notification. The server stores its Arabic text and, beside it, the
// values in that text (backend/app/Support/StaffNotificationKind.php). A row written before a kind had
// values keeps its Arabic text.
import { countWords } from './countWords.mjs';
import { formatCurrency } from './staffCurrency.mjs';

// ADR 0039: plain text, so a name or typed text sits in a first-strong isolate and a code in an LTR one.
const name = text => `\u2068${text}\u2069`;
const code = text => `\u2066${text}\u2069`;
const pieces = count => countWords('piece', count, 'en');
const signed = amount => (Number(amount) > 0 ? '+' : '') + formatCurrency(amount);
const customerName = customer => (customer === null ? 'a customer' : name(customer));
const actorName = actor => (actor === null ? 'the Stores Manager' : name(actor));
const typedNote = note => (note === null ? '' : ` ${name(note)}`);

// The Arabic text names as many (NotificationService::NAMED_PRODUCTS).
const NAMED_PRODUCTS = 3;
const PRODUCT_REQUESTS = { addition: 'Addition', modification: 'Edit', restock: 'Restock' };
const SPECIAL_REQUESTS = { custom: 'New custom order', wholesale: 'New wholesale request', restoration: 'New restoration request' };
const SUPPORT_EVENTS = {
  created: 'New support conversation from',
  reopened: 'Support conversation reopened by',
  customer_replied: 'New support reply from',
};
const TRANSFER_TITLES = {
  incoming: 'Incoming transfer',
  shortage: 'Transfer shortage',
  follow_up: 'Transfer shortage follow-up',
  cancelled: 'Transfer cancelled',
};

/** Reads only what is there: a value the row does not have stops the sentence instead of printing "undefined". */
function known(values) {
  return new Proxy(values, {
    get(target, key) {
      if (!Object.hasOwn(target, key)) throw new Error(`no value for ${String(key)}`);
      return target[key];
    },
  });
}

const transferTitle = ({ title, reference }) => `${known(TRANSFER_TITLES)[title]} ${code(reference)}`;

// Each kind's title and description: the title says what happened, with the number of its record, and the description
// only what the title does not say. Every text starts with an English word: the screen takes a text's
// direction from its first letter, which an Arabic name would turn.
const SENTENCES = {
  new_order: ({ order_number, customer, amount }) => [
    `New order ${code(order_number)}`,
    `From ${customerName(customer)} for ${formatCurrency(amount)}.`,
  ],
  fulfillment_task: ({ order_number, with_order }) => (with_order
    ? [`New order ${code(order_number)}`, 'You have a fulfillment task for this order, to send to the Online Store.']
    : [`Fulfillment task for order ${code(order_number)}`, 'Assigned to your branch, to send to the Online Store.']),
  order_shortage: ({ order_number, source, product, quantity }) => [
    `Shortage on order ${code(order_number)}`,
    `Missing at ${name(source)}: ${pieces(quantity)} of ${name(product)}. Choose another source, or agree with the customer.`,
  ],
  refused_parcel: ({ order_number }) => [
    `Parcel refused at delivery ${code(order_number)}`,
    'The courier will bring it back to your branch. Receive and inspect it in “Courier parcels”.',
  ],
  product_request: ({ type, branch, products }) => {
    const request = known(PRODUCT_REQUESTS)[type];
    const names = products.slice(0, NAMED_PRODUCTS).map(name).join(', ');
    const more = products.length - NAMED_PRODUCTS;
    return [
      `New ${request.toLowerCase()} request`,
      `From ${name(branch)}${names && `: ${names}`}${more > 0 ? ` (+${more})` : ''}.`,
    ];
  },
  contact_message: ({ subject, customer }) => [
    'New customer message',
    subject === null
      ? `Without a subject, from ${customerName(customer)}.`
      : `About “${name(subject)}”, from ${customerName(customer)}.`,
  ],
  special_request: ({ type, number, customer, organization }) => [
    `${known(SPECIAL_REQUESTS)[type]} ${code(`#${number}`)}`,
    `From ${customerName(customer)}${organization === null ? '' : `: ${name(organization)}`}.`,
  ],
  low_stock: ({ product, quantity }) => [
    'Low stock alert',
    `Remaining: ${pieces(quantity)} of “${name(product)}”.`,
  ],
  settlement_sent: ({ reference, amount, branch }) => [
    `Settlement payment in transit ${code(reference)}`,
    `The online manager sent ${formatCurrency(amount)} to ${name(branch)}. Count the money and confirm what actually arrived.`,
  ],
  settlement_received: ({ reference, amount, branch, recipient }) => [
    `Settlement payment received ${code(reference)}`,
    `Receipt of ${formatCurrency(amount)} at ${name(branch)} was confirmed by ${recipient === null ? 'the store manager' : name(recipient)}.`,
  ],
  settlement_short: ({ reference, branch, sent, received, missing }) => [
    `Settlement payment shortage ${code(reference)}`,
    `The Online Store sent ${formatCurrency(sent)} to ${name(branch)} and only ${formatCurrency(received)} arrived. The difference of ${formatCurrency(missing)} is under review.`,
  ],
  transfer_shipped: ({ title, reference, product, quantity }) => [
    transferTitle({ title, reference }),
    `Sent to you: ${name(product)}, ${pieces(quantity)}. Open it to confirm what you actually counted.`,
  ],
  transfer_received: ({ title, reference, product, received, quantity }) => [
    transferTitle({ title, reference }),
    `Receipt of ${name(product)} is complete: ${received} of ${quantity} arrived.`,
  ],
  transfer_received_short: ({ title, reference, product, received, remaining }) => [
    transferTitle({ title, reference }),
    `Receipt recorded: ${pieces(received)} of ${name(product)}. Still reserved and under review: ${pieces(remaining)}.`,
  ],
  transfer_short: ({ title, reference, product, quantity, received, remaining }) => [
    transferTitle({ title, reference }),
    `Sent: ${pieces(quantity)} of ${name(product)}. Received: ${received}. Under review: ${pieces(remaining)}.`,
  ],
  transfer_found_reported: ({ title, reference, product, found }) => [
    transferTitle({ title, reference }),
    `You reported finding ${pieces(found)} of ${name(product)}. Waiting for the Stores Manager’s approval.`,
  ],
  transfer_found_to_approve: ({ title, reference, product, found, sender, order_number }) => [
    transferTitle({ title, reference }),
    `The sender at ${name(sender)} reported finding ${pieces(found)} of ${name(product)}${order_number === null
      ? '. Approving it returns this quantity to their available stock.'
      : ` for order ${code(order_number)}. Waiting for your approval.`}`,
  ],
  transfer_never_left: ({ title, reference, product, sender, remaining, order_number }) => [
    transferTitle({ title, reference }),
    `Missing at ${name(sender)}: ${pieces(remaining)} of ${name(product)} for order ${code(order_number)}. Reserved and under review.`,
  ],
  transfer_never_left_resolved: ({ title, reference, product, found, lost, order_number }) => [
    transferTitle({ title, reference }),
    `The follow-up is closed. ${name(product)} for order ${code(order_number)}: ${found} found, ${lost} lost.`,
  ],
  transfer_resolved: ({ title, reference, quantity, received }) => [
    transferTitle({ title, reference }),
    `The follow-up is closed: ${pieces(quantity)} sent, ${received} received. The rest was settled by the result of the review.`,
  ],
  transfer_cancelled: ({ title, reference, product, quantity }) => [
    transferTitle({ title, reference }),
    `Before it was sent: ${name(product)}, ${pieces(quantity)}. No stock moved.`,
  ],
  cash_count_variance: ({ count, amount, site }) => [
    'Cash count difference',
    `At ${name(site)}: ${formatCurrency(amount)}, in count no. ${count}.`,
  ],
  variance_adjustment: ({ actor, reference, site, amount, balance, reason }) => [
    'Treasury variance adjustment',
    `At ${name(site)}: ${signed(amount)}, recorded by ${actorName(actor)}. Book balance after it: ${formatCurrency(balance)}. Reference ${code(reference)}. Reason: ${name(reason)}`,
  ],
  treasury_reversal: ({ actor, reference, original_reference, site, amount, balance, reason }) => [
    'Management treasury movement reversed',
    `At ${name(site)}: ${signed(amount)}, recorded by ${actorName(actor)}. Movement ${code(original_reference)}, reversal ${code(reference)}. Book balance after it: ${formatCurrency(balance)}. Reason: ${name(reason)}`,
  ],
  treasury_withdrawal: ({ actor, reference, site, amount, balance, note }) => [
    'Withdrawal to the management treasury',
    `From ${name(site)}: ${formatCurrency(amount)}, recorded by ${actorName(actor)}. Remaining book balance: ${formatCurrency(balance)}. Reference ${code(reference)}.${typedNote(note)}`,
  ],
  treasury_funding: ({ actor, reference, site, amount, balance, note }) => [
    'Funding from the management treasury',
    `To ${name(site)}: ${formatCurrency(amount)}, recorded by ${actorName(actor)}. Book balance after it: ${formatCurrency(balance)}. Reference ${code(reference)}.${typedNote(note)}`,
  ],
  support_message: ({ event, customer, preview }) => [
    `${known(SUPPORT_EVENTS)[event]} ${name(customer)}`,
    preview ?? 'Sent an image in a support conversation.',
  ],
  internal_message: ({ sender, preview }) => [
    `Internal message from ${name(sender)}`,
    preview ?? 'Sent an image in an internal conversation.',
  ],
};

export const STAFF_NOTIFICATION_KINDS = Object.keys(SENTENCES);

/** @param notification a row as the API sends it: `{ title, description, translation? }` */
export function englishNotificationText({ title, description, translation }) {
  const arabic = { title, description };
  if (!Object.hasOwn(SENTENCES, translation?.key ?? '')) return arabic;
  try {
    const [englishTitle, englishDescription] = SENTENCES[translation.key](known(translation));
    return { title: englishTitle, description: englishDescription };
  } catch (error) {
    // One unreadable row must not take the whole list down.
    console.error('englishNotificationText: showing the Arabic text', { key: translation.key, message: error.message });
    return arabic;
  }
}
