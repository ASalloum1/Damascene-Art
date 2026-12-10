// PROTOTYPE ONLY (#96 review moderation). Stand-in reviews and an in-memory API
// shaped on the planned contract; nothing here reaches the server. The #96
// implementation session deletes this file with the switcher and the losing
// variants.

import { DECISION_WINDOW_HOURS, PUBLIC_REPLY_MAX } from './reviewModerationModel.js';

const HOUR = 3600000;
const DAY = 24 * HOUR;

const LONG_TEXT = 'طلبت فانوساً نحاسياً للهدية قبل العيد بأسبوعين، ووصل بعد العيد بثلاثة أيام. التغليف كان ممتازاً والقطعة نفسها جميلة جداً والنقش دقيق، لكن الزجاج الملوّن في أحد الجوانب كان مشروخاً من الداخل. تواصلت مع خدمة العملاء مرتين ولم يصلني رد واضح حتى الآن. أتمنى أن تهتموا بمواعيد التوصيل في المواسم وأن تفحصوا القطع قبل الشحن، فالسعر ليس قليلاً والهدية فقدت معناها بعد العيد.';

const LONG_REPLY = (() => {
  const base = 'نعتذر منك بصدق عن تأخر الطلب وعن الشرخ في الزجاج. راجعنا الشحنة مع فريق التغليف، والقطعة خرجت سليمة من المشغل لكنها تعرضت لضغط أثناء النقل، وقد غيّرنا طريقة تثبيت الألواح الزجاجية في كل الفوانيس منذ ذلك اليوم. أرسلنا إليك فانوساً بديلاً بلا تكلفة، وسيتواصل معك مدير المتجر شخصياً لتحديد موعد التسليم المناسب لك. ';
  let text = '';
  while (text.length + base.length <= PUBLIC_REPLY_MAX) text += base;
  return (text + base).slice(0, PUBLIC_REPLY_MAX);
})();

const ADMIN = 'Admin User';
const ONLINE = 'Online Manager';

/**
 * Builds the stand-in list. Times are relative to `now`, so the overdue and
 * due-soon examples stay in their state whenever the owner opens the page.
 */
export function buildPrototypeReviews(now = Date.now()) {
  const at = (msAgo) => new Date(now - msAgo).toISOString();
  const review = (fields) => {
    const start = fields.edited_at ?? fields.submitted_at;
    const due = new Date(new Date(start).getTime() + DECISION_WINDOW_HOURS * HOUR).toISOString();
    return {
      email: 'customer@example.com',
      store: 'Damascene Art Downtown',
      status_label: '',
      moderation: null,
      public_reply: null,
      // Beyond the current contract: the customer's account (null when the review
      // has none) and the support conversation started from this review.
      customer_user_id: 500 + fields.id,
      support_conversation: null,
      auto_published: false,
      overdue: fields.status === 'pending' && now > new Date(due).getTime(),
      decision_due_at: due,
      date: (fields.edited_at ?? fields.submitted_at).slice(0, 10),
      ...fields,
    };
  };

  return [
    review({ id: 101, source: 'product', customer: 'سارة الحلبي', product: 'فانوس نحاسي مزخرف', rating: 1, status: 'pending', submitted_at: at(80 * HOUR), text: LONG_TEXT }),
    review({ id: 102, source: 'customer', customer: 'Omar Khaled', product: null, store: null, rating: 3, status: 'pending', submitted_at: at(6 * DAY + 2 * HOUR), text: 'The staff were kind but the shop was closed at the hours listed online. Please update the opening times.' }),
    review({ id: 103, source: 'product', customer: 'ليلى سعد', product: 'صندوق موزاييك', rating: 4, status: 'pending', submitted_at: at(61 * HOUR), text: 'الصندوق جميل جداً، لكن المفصلة كانت قاسية قليلاً في البداية.' }),
    review({ id: 104, source: 'product', customer: 'Rami Haddad', product: 'Damascus Lantern', rating: 2, status: 'pending', submitted_at: at(5 * HOUR), text: 'Smaller than in the photos. Call me on 0944 123 456 to arrange a refund.' }),
    review({
      id: 105, source: 'product', customer: 'هبة النوري', product: 'صينية نحاسية محفورة', rating: 2, status: 'pending',
      submitted_at: at(9 * DAY), edited_at: at(3 * HOUR),
      text: 'وصلت الصينية بخدش واضح على الحافة. عدّلت تقييمي بعد حذف رقم هاتفي.',
      moderation: { action: 'hidden', reason: 'personal_data', by: ONLINE, at: at(8 * DAY) },
    }),
    review({ id: 106, source: 'product', customer: 'Nour Aziz', product: 'Wall Hanging', rating: 4, status: 'published', auto_published: true, submitted_at: at(9 * DAY), text: 'Lovely colours, it brightened the whole room.' }),
    review({
      id: 107, source: 'product', customer: 'محمد الشامي', product: 'مرآة موزاييك', rating: 5, status: 'published', submitted_at: at(4 * DAY),
      text: 'تحفة حقيقية، تشعر بروح الشام في كل قطعة.',
      moderation: { action: 'published', reason: null, by: ADMIN, at: at(3 * DAY) },
      public_reply: { text: 'شكراً لكلماتك الجميلة يا محمد، يسعدنا أن المرآة وجدت مكانها في بيتك.', by: ADMIN, at: at(3 * DAY - 2 * HOUR) },
    }),
    review({
      id: 108, source: 'product', customer: 'Yara Mansour', product: 'Ramadan Candle Set', rating: 2, status: 'published', submitted_at: at(12 * DAY),
      text: 'Arrived late and one candle holder had a crack in the glass.',
      moderation: { action: 'published', reason: null, by: ONLINE, at: at(11 * DAY) },
      public_reply: { text: LONG_REPLY, by: ONLINE, at: at(10 * DAY) },
      support_conversation: { id: 41, status: 'open', last_message_at: at(9 * DAY) },
    }),
    review({ id: 109, source: 'product', customer: 'زائر', customer_user_id: null, email: null, product: 'سجادة صلاة مطرزة', rating: 1, status: 'rejected', submitted_at: at(5 * DAY), text: 'كلام مسيء للبائعين ولأهل المدينة لا نعيده هنا.', moderation: { action: 'hidden', reason: 'abuse', by: ADMIN, at: at(5 * DAY - 3 * HOUR) } }),
    review({ id: 110, source: 'product', customer: 'Fadi K.', product: 'Copper Tray', rating: 5, status: 'rejected', submitted_at: at(7 * DAY), text: 'Great tray! Contact Fadi at fadi.k@example.com or Al-Hamra St. 12 for custom orders.', moderation: { action: 'hidden', reason: 'personal_data', by: ONLINE, at: at(7 * DAY - 5 * HOUR) } }),
    review({ id: 111, source: 'customer', customer: 'أبو خالد', product: null, store: null, rating: 3, status: 'rejected', submitted_at: at(6 * DAY), text: 'مباراة الأمس كانت ظالمة والحكم منحاز.', moderation: { action: 'hidden', reason: 'off_topic', by: ADMIN, at: at(6 * DAY - HOUR) } }),
    review({ id: 112, source: 'product', customer: 'DealsBot', product: 'Gift Basket', rating: 5, status: 'rejected', submitted_at: at(2 * DAY), text: 'Cheapest Damascene crafts at www.example-deals.test — 70% off today only!!!', moderation: { action: 'hidden', reason: 'spam', by: ONLINE, at: at(2 * DAY - HOUR) } }),
    review({ id: 113, source: 'product', customer: 'عميل جديد', product: 'مزهرية خزفية', rating: 1, status: 'rejected', submitted_at: at(3 * DAY), text: 'أسوأ منتج، لا تشتروا.', moderation: { action: 'hidden', reason: 'fake', by: ADMIN, at: at(3 * DAY - 4 * HOUR) } }),
  ];
}

/** Moderation events for one review, newest first. */
function buildEvents(review) {
  const events = [];
  if (review.auto_published) {
    events.push({ action: 'auto_published', reason: null, actor: 'system', at: new Date(new Date(review.submitted_at).getTime() + 7 * DAY).toISOString() });
  }
  if (review.public_reply) events.push({ action: 'reply_added', reason: null, actor: review.public_reply.by, at: review.public_reply.at });
  if (review.edited_at) events.push({ action: 'customer_edit', reason: null, actor: 'customer', at: review.edited_at });
  if (review.moderation) events.push({ action: review.moderation.action, reason: review.moderation.reason, actor: review.moderation.by, at: review.moderation.at });
  if (review.id === 108) events.push({ action: 'hidden', reason: 'abuse', actor: ADMIN, at: new Date(new Date(review.submitted_at).getTime() + 3 * HOUR).toISOString() });
  return events.toSorted((a, b) => (a.at < b.at ? 1 : -1));
}

/** Data states the switcher can force, to show every loading, empty and error state. */
export const PROTOTYPE_STATES = ['ok', 'list-loading', 'list-empty', 'list-error', 'log-loading', 'log-empty', 'log-error', 'save-error'];

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const never = () => new Promise(() => {});
const fail = async (ms) => {
  await wait(ms);
  throw new Error('Prototype stand-in failure');
};

/**
 * In-memory API with the planned endpoints' shapes. `getReviews` and
 * `setReviews` read and write the host page's stand-in list.
 */
export function createPrototypeApi({ getReviews, setReviews, state, actor }) {
  const extraEvents = new Map();
  const find = (source, id) => getReviews().find((r) => r.source === source && r.id === id);
  const replace = (updated) => {
    setReviews((list) => list.map((r) => (r.source === updated.source && r.id === updated.id ? updated : r)));
    return updated;
  };
  const record = (review, event) => {
    const key = `${review.source}-${review.id}`;
    extraEvents.set(key, [{ ...event, actor, at: new Date().toISOString() }, ...(extraEvents.get(key) ?? [])]);
  };

  return {
    async updateStatus(source, id, { status, reason }) {
      if (state === 'save-error') return fail(700);
      await wait(550);
      const review = find(source, id);
      const action = status === 'published' ? 'published' : 'hidden';
      record(review, { action, reason: reason ?? null });
      return { review: replace({
        ...review,
        status,
        overdue: false,
        auto_published: false,
        moderation: { action, reason: reason ?? null, by: actor, at: new Date().toISOString() },
      }) };
    },
    async savePublicReply(source, id, { text }) {
      if (state === 'save-error') return fail(700);
      await wait(550);
      const review = find(source, id);
      record(review, { action: review.public_reply ? 'reply_updated' : 'reply_added', reason: null });
      return { review: replace({ ...review, public_reply: { text, by: actor, at: new Date().toISOString() } }) };
    },
    async removePublicReply(source, id) {
      if (state === 'save-error') return fail(700);
      await wait(450);
      const review = find(source, id);
      record(review, { action: 'reply_removed', reason: null });
      return { review: replace({ ...review, public_reply: null }) };
    },
    async startConversation(source, id, { subject, body }) {
      if (state === 'save-error') return fail(700);
      await wait(600);
      const review = find(source, id);
      if (!subject || !body) throw new Error('Prototype stand-in: subject and body are required');
      // The real call is POST support-conversations with customer_user_id, subject and body.
      return { review: replace({ ...review, support_conversation: { id: 900 + review.id, status: 'open', last_message_at: new Date().toISOString() } }) };
    },
    async events(source, id, signal) {
      if (state === 'log-loading') return never();
      if (state === 'log-error') return fail(650);
      await wait(400);
      if (signal?.aborted) return { events: [] };
      if (state === 'log-empty') return { events: [] };
      const review = find(source, id);
      if (!review) return { events: [] };
      return { events: [...(extraEvents.get(`${source}-${id}`) ?? []), ...buildEvents(review)] };
    },
  };
}
