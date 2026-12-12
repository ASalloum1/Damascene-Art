// PROTOTYPE ONLY (#244). Stand-in custom («طلب مخصص») and wholesale («طلب جملة») requests
// for the admin board and log, shaped like `BackofficeService::mapMessage` plus fields the
// server does not have yet (lines, budget, photo, decision, collected amounts). Nothing here
// is read from or written to the server.
//
// ROUND 2 (owner, 11 Dec 2026):
// - Admin only. Statuses before the decision: جديد، قيد المعالجة، تم الرد، and the two new
//   ones بانتظار التسعير and بانتظار موافقة الزبون على السعر.
// - The admin then accepts (entering the price agreed with the customer) or rejects. An
//   accepted request follows the online-order path: قيد التجهيز، تم الشحن، تم التسليم.
// - A request that is not accepted ends one of two ways (owner, decision 8ج): «مرفوض» when
//   the store declines it, «مغلق» when the inquiry ended or the customer chose not to go on.
//   Both leave the board for the log, so the board keeps its six columns.
// - The customer sees «بانتظار الموافقة» until the decision.
// - Each request records the amounts actually collected; the log sums them per period.
//
// ROUND 3 (owner, 12 Dec 2026, #245 follow-ups 35, 36, 54, 57, 68):
// - The board has two tabs. «قبل القرار»: جديد، قيد المتابعة (in_progress and replied, the
//   replied ones badged «تم الرد»)، التسعير (awaiting_quote and awaiting_customer, badged).
//   «قيد التنفيذ»: قيد التجهيز، تم الشحن. Delivered, rejected, closed and cancelled
//   requests leave the board for the log.
// - The amount collected is recorded once, when the admin marks the request «تم التسليم»
//   (#263): it defaults to the agreed price. The log counts it in the period it was collected.
// - Only the admin cancels an accepted request (68): `cancellation` {at, reason}, the
//   acceptance and its price stay, as in #260's presenter.

import { STAND_IN_PRODUCTS, productName } from './wholesaleFields.js';

/** Stages before the decision, in board order. */
export const STATUSES = ['new', 'in_progress', 'replied', 'awaiting_quote', 'awaiting_customer'];
/** The online-order path an accepted request follows. */
export const EXECUTION_STATUSES = ['processing', 'shipped', 'completed'];
/** The board's two tabs and their columns (owner, follow-up 35). */
export const BOARD_TABS = {
  before: ['new', 'follow_up', 'pricing'],
  execution: ['processing', 'shipped'],
};
export const BOARD_COLUMNS = [...BOARD_TABS.before, ...BOARD_TABS.execution];
/** How a request ended: it leaves the board for the log. */
export const ENDED_STATUSES = ['completed', 'rejected', 'closed', 'cancelled'];

export const STATUS_META = {
  new: { ar: 'جديد', en: 'New' },
  in_progress: { ar: 'قيد المعالجة', en: 'In progress' },
  replied: { ar: 'تم الرد', en: 'Replied' },
  awaiting_quote: { ar: 'بانتظار التسعير', en: 'Awaiting a quote' },
  awaiting_customer: {
    ar: 'بانتظار موافقة الزبون على السعر',
    en: 'Awaiting the customer’s approval of the price',
    short: { ar: 'بانتظار موافقة الزبون', en: 'Awaiting the customer' },
  },
  processing: { ar: 'قيد التجهيز', en: 'Preparing' },
  shipped: { ar: 'تم الشحن', en: 'Shipped' },
  completed: { ar: 'تم التسليم', en: 'Delivered' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  closed: { ar: 'مغلق', en: 'Closed' },
  cancelled: { ar: 'ملغي', en: 'Cancelled' },
  execution: { ar: 'قيد التنفيذ', en: 'Being executed' },
  // Board columns that hold more than one stage.
  follow_up: { ar: 'قيد المتابعة', en: 'Following up' },
  pricing: { ar: 'التسعير', en: 'Pricing' },
};

export const TYPE_META = {
  special_order: { ar: 'طلب مخصص', en: 'Custom order', short: { ar: 'مخصص', en: 'Custom' } },
  wholesale: { ar: 'طلب جملة', en: 'Wholesale request', short: { ar: 'جملة', en: 'Wholesale' } },
};

export const statusLabel = (status, english) => STATUS_META[status]?.[english ? 'en' : 'ar'] ?? status;
export const shortStatusLabel = (status, english) => (STATUS_META[status]?.short ?? STATUS_META[status])?.[english ? 'en' : 'ar'] ?? status;
export const typeLabel = (type, english) => TYPE_META[type]?.[english ? 'en' : 'ar'] ?? type;

export const isOpen = (request) => STATUSES.includes(request.status);
export const isExecuting = (request) => request.status === 'processing' || request.status === 'shipped';
export const isEnded = (request) => ENDED_STATUSES.includes(request.status);
export const onBoard = (request) => isOpen(request) || isExecuting(request);
const COLUMN_OF_STATUS = {
  new: 'new',
  in_progress: 'follow_up',
  replied: 'follow_up',
  awaiting_quote: 'pricing',
  awaiting_customer: 'pricing',
  processing: 'processing',
  shipped: 'shipped',
};
export const columnOf = (request) => COLUMN_OF_STATUS[request.status] ?? null;
export const tabOf = (request) => (isExecuting(request) ? 'execution' : 'before');

/** What the customer sees in «طلباتي». */
export function customerStatusLabel(request, english) {
  if (isOpen(request)) return english ? 'Awaiting approval' : 'بانتظار الموافقة';
  return statusLabel(request.status, english);
}

/** The next step on the online-order path, or null once delivered. */
export function nextExecutionStatus(status) {
  const index = EXECUTION_STATUSES.indexOf(status);
  return index >= 0 && index < EXECUTION_STATUSES.length - 1 ? EXECUTION_STATUSES[index + 1] : null;
}

export const collectedAmount = (request) => (request.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0);

/** «طلب مخصص #41» ended: how and when, with the reason or note the admin wrote (or null). */
export function endingOf(request) {
  if (request.status === 'cancelled') return { kind: 'cancelled', at: request.cancellation?.at, reason: request.cancellation?.reason ?? null };
  if (request.status === 'rejected' || request.status === 'closed') return { kind: request.status, at: request.decision?.at, reason: request.decision?.reason ?? null };
  return null;
}

/** «طلب جملة #12», "Wholesale request #12": the two kinds live in separate tables, so ids repeat. */
export const requestReference = (request, english) => `${typeLabel(request.type_key, english)} #${request.id}`;

// The prototype's clock. Relative dates, the delivery flag, the log's current period and
// every in-session change use it, so the demo reads the same on any review day.
export const PROTOTYPE_NOW = new Date('2026-12-10T18:00:00+03:00');
let clockTicks = 0;
/** A timestamp for an in-session change: the prototype's "now", a minute later each time. */
export function stamp() {
  clockTicks += 1;
  return new Date(PROTOTYPE_NOW.getTime() + clockTicks * 60000).toISOString();
}

const base = (type) => (fields) => ({
  kind: type === 'wholesale' ? 'wholesale' : 'special-order',
  type_key: type,
  key: `${type}-${fields.id}`,
  store_id: null,
  store: null,
  support_conversation: null,
  reply: null,
  decision: null,
  payments: [],
  unread: false,
  photo: null,
  ...fields,
});
const custom = base('special_order');
const wholesale = base('wholesale');

/** Fresh copy on every call: the in-memory store mutates its own list. */
export function buildStandInRequests() {
  return [...currentRequests(), ...historyRequests()];
}

/** The requests on the board today, one or two per stage. */
function currentRequests() {
  return [
    wholesale({
      id: 12,
      customer: { name: 'سامر خوري', email: 'samer.khoury@example.com', phone: '+963 944 123 456' },
      organization: { name: 'فندق الياسمين', type: 'hotel' },
      contact: { name: 'سامر خوري', phone: '+963 944 123 456' },
      items: [
        { product_id: 4, quantity: 40, description: 'للممرات والردهة' },
        { product_id: 3, quantity: 25, description: '' },
      ],
      budget: { amount: 6000, basis: 'total' },
      delivery: { date: '2027-01-20', city: 'دمشق' },
      customizations: ['logo', 'gift_wrap'],
      notes: 'نجدد ديكور الفندق قبل الموسم. نريد الفوانيس بلون نحاسي داكن، والصواني بشعار الفندق محفوراً في الوسط.',
      photo: '/storage/damascus-lantern.jpg',
      status: 'new',
      unread: true,
      date: '2026-12-10T16:42:00+03:00',
    }),
    custom({
      id: 41,
      customer: { name: 'رنا الحلبي', email: 'rana.halabi@example.com', phone: '+963 955 210 744' },
      items: [
        { product_id: 1, quantity: 1, description: 'بإطار عريض، 60×40 سم، أزرق وذهبي بنقشة هندسية مثل الصورة لكن بألوان أهدأ، وتعليق أفقي.' },
      ],
      budget: 450,
      photo: '/storage/mosaic-mirror.jpg',
      status: 'new',
      unread: true,
      date: '2026-12-10T11:05:00+03:00',
    }),
    custom({
      id: 39,
      customer: { name: 'Sara Haddad', email: 'sara.haddad@example.com', phone: '+44 7700 900 214' },
      items: [
        { product_id: 6, quantity: 3, description: 'Two cushion covers and a table runner in burgundy and gold silk brocade, damask rose pattern, to match an old family piece.' },
      ],
      budget: 300,
      photo: '/storage/wall-hanging.jpg',
      status: 'new',
      unread: true,
      date: '2026-12-09T08:44:00+03:00',
    }),
    custom({
      id: 40,
      customer: { name: 'أحمد الشامي', email: 'ahmad.shami@example.com', phone: '+963 933 402 118' },
      items: [
        { product_id: null, quantity: 1, description: 'طاولة جانبية من خشب الجوز مطعّمة بالصدف الأبيض، 120×45 سم، بأرجل قابلة للفك من أجل الشحن.' },
      ],
      budget: 900,
      photo: '/storage/wooden-box.jpg',
      status: 'in_progress',
      support_conversation: { id: 18, status: 'open', unread: 0 },
      date: '2026-12-07T14:12:00+03:00',
    }),
    wholesale({
      id: 9,
      customer: { name: 'هبة منصور', email: 'heba@arabesque.example.com', phone: '+962 79 640 3381' },
      organization: { name: 'متجر أرابيسك', type: 'retailer' },
      contact: { name: 'هبة منصور', phone: '+962 79 640 3381' },
      items: [
        { product_id: 1, quantity: 30, description: '' },
        { product_id: 5, quantity: 50, description: 'ألوان متنوعة' },
      ],
      budget: { amount: 3500, basis: 'total' },
      delivery: { date: '2027-01-10', city: 'عمّان' },
      customizations: [],
      notes: 'طلب أولي لمتجرنا، ونرغب في اتفاق توريد دوري إن ناسبتنا الأسعار.',
      status: 'replied',
      support_conversation: { id: 24, status: 'open', unread: 0 },
      reply: 'أرسلنا مدة التصنيع لكل منتج، وننتظر أن تؤكد الكميات.',
      date: '2026-12-05T12:00:00+03:00',
    }),
    wholesale({
      id: 10,
      customer: { name: 'مازن العطار', email: 'mazen@beitjeddi.example.com', phone: '+963 933 870 004' },
      organization: { name: 'مطعم بيت جدي', type: 'restaurant' },
      contact: { name: 'مازن العطار', phone: '+963 933 870 004' },
      items: [
        { product_id: 3, quantity: 60, description: 'صواني تقديم بأحجام مختلفة' },
        { product_id: null, quantity: 12, description: 'سطوح طاولات دائرية من الفسيفساء بقطر 70 سم' },
      ],
      budget: null,
      delivery: { date: '2026-12-28', city: 'حلب' },
      customizations: [],
      notes: 'الافتتاح آخر الشهر، نحتاج معرفة ما يمكن تسليمه قبل الموعد.',
      status: 'awaiting_quote',
      support_conversation: { id: 26, status: 'open', unread: 1 },
      date: '2026-12-09T19:20:00+03:00',
    }),
    wholesale({
      id: 11,
      customer: { name: 'ليلى نسيم', email: 'layla@naseem-gifts.example.com', phone: '+961 70 555 210' },
      organization: { name: 'شركة نسيم للهدايا', type: 'company' },
      contact: { name: 'ليلى نسيم', phone: '+961 70 555 210' },
      items: [
        { product_id: 2, quantity: 120, description: 'حفر شعار الشركة على الغطاء' },
        { product_id: 7, quantity: 120, description: '' },
      ],
      budget: { amount: 35, basis: 'unit' },
      delivery: { date: '2027-02-05', city: 'بيروت' },
      customizations: ['logo', 'gift_wrap', 'card', 'other'],
      notes: 'هدايا رمضان لعملاء الشركة. نحتاج عينة واحدة قبل التصنيع الكامل.',
      photo: '/storage/wooden-box.jpg',
      status: 'awaiting_customer',
      support_conversation: { id: 21, status: 'open', unread: 2 },
      reply: 'أرسلنا عرض السعر: 32 $ للطقم الواحد مع الحفر والتغليف، أي 7,680 $ للكمية كلها.',
      date: '2026-12-08T09:30:00+03:00',
    }),
    custom({
      id: 38,
      customer: { name: 'نور قباني', email: 'nour.qabbani@example.com', phone: '+963 944 771 305' },
      items: [
        { product_id: 3, quantity: 1, description: 'صينية من النحاس الأحمر بقطر 50 سم، منقوش عليها اسم العائلة بالخط الثلث، هدية زواج.' },
      ],
      budget: 250,
      status: 'processing',
      support_conversation: { id: 15, status: 'open', unread: 0 },
      decision: { kind: 'accepted', at: '2026-12-06T13:10:00+03:00', price: 260 },
      date: '2026-12-03T17:25:00+03:00',
    }),
    wholesale({
      id: 8,
      customer: { name: 'ريم الأتاسي', email: 'reem@dar-alward.example.com', phone: '+963 944 650 902' },
      organization: { name: 'دار الورد للمناسبات', type: 'company' },
      contact: { name: 'ريم الأتاسي', phone: '+963 944 650 902' },
      items: [{ product_id: 7, quantity: 80, description: 'بعلب ذهبية' }],
      budget: { amount: 2200, basis: 'total' },
      delivery: { date: '2026-12-30', city: 'حمص' },
      customizations: ['gift_wrap', 'other'],
      notes: 'نريد شريطاً بلون العاج على كل علبة، واسم العروسين على البطاقة.',
      status: 'processing',
      support_conversation: { id: 29, status: 'open', unread: 0 },
      decision: { kind: 'accepted', at: '2026-12-09T12:40:00+03:00', price: 2150 },
      date: '2026-12-04T15:00:00+03:00',
    }),
    wholesale({
      id: 7,
      customer: { name: 'وسيم داود', email: 'w.dawood@culture.example.com', phone: '+963 11 221 9087' },
      organization: { name: 'مديرية الثقافة', type: 'public' },
      contact: { name: 'وسيم داود', phone: '+963 11 221 9087' },
      items: [{ product_id: 8, quantity: 200, description: 'هدايا ضيوف المهرجان' }],
      budget: { amount: 18000, basis: 'total' },
      delivery: { date: '2026-12-15', city: 'دمشق' },
      customizations: ['card'],
      notes: '',
      photo: '/storage/gift-basket.jpg',
      status: 'shipped',
      decision: { kind: 'accepted', at: '2026-11-04T10:00:00+03:00', price: 17500 },
      date: '2026-11-02T10:10:00+03:00',
    }),
    custom({
      id: 34,
      customer: { name: 'ماهر السباعي', email: 'maher.sibai@example.com', phone: '+963 955 330 418' },
      items: [{ product_id: 1, quantity: 1, description: 'مرآة فسيفساء دائرية بقطر 80 سم، بألوان ترابية.' }],
      budget: 400,
      photo: '/storage/mosaic-mirror.jpg',
      status: 'cancelled',
      decision: { kind: 'accepted', at: '2026-11-26T11:00:00+03:00', price: 380 },
      cancellation: { at: '2026-12-07T09:20:00+03:00', reason: 'اتصل الزبون واعتذر عن الطلب قبل بدء التصنيع.' },
      date: '2026-11-22T16:30:00+03:00',
    }),
    custom({
      id: 33,
      customer: { name: 'غادة الخطيب', email: 'ghada.khatib@example.com', phone: '+963 933 118 204' },
      items: [{ product_id: 6, quantity: 2, description: 'معلّقتان متطابقتان بعرض متر لكل منهما.' }],
      budget: 260,
      status: 'completed',
      decision: { kind: 'accepted', at: '2026-11-18T14:00:00+03:00', price: 280 },
      payments: [{ amount: 280, at: '2026-12-02T17:10:00+03:00' }],
      delivered_at: '2026-12-02T17:10:00+03:00',
      date: '2026-11-15T10:20:00+03:00',
    }),
    wholesale({
      id: 6,
      customer: { name: 'طارق حمدان', email: 'tareq@cafe-shams.example.com', phone: '+963 988 402 117' },
      organization: { name: 'مقهى شمس', type: 'restaurant' },
      contact: { name: 'طارق حمدان', phone: '+963 988 402 117' },
      items: [{ product_id: 3, quantity: 30, description: '' }],
      budget: null,
      delivery: { date: '2027-01-05', city: 'دمشق' },
      customizations: [],
      notes: '',
      status: 'rejected',
      decision: { kind: 'rejected', at: '2026-12-09T10:05:00+03:00', reason: null },
      date: '2026-12-06T13:45:00+03:00',
    }),
    custom({
      id: 36,
      customer: { name: 'هبة الصباغ', email: 'hiba.sabbagh@example.com', phone: '+963 933 402 718' },
      items: [{ product_id: 2, quantity: 1, description: 'علبة مطعّمة بالصدف للمجوهرات، بقفل نحاسي صغير.' }],
      budget: 90,
      status: 'closed',
      decision: { kind: 'closed', at: '2026-12-08T15:30:00+03:00', reason: 'قررت الزبونة عدم المتابعة بعد معرفة مدة التنفيذ.' },
      date: '2026-12-05T10:15:00+03:00',
    }),
    custom({
      id: 35,
      customer: { name: 'كريم يوسف', email: 'karim.youssef@example.com', phone: '+963 988 115 620' },
      items: [{ product_id: 5, quantity: 1, description: 'مزهرية زجاج منفوخ بفوهة واسعة، أخضر زيتوني، ارتفاع 30 سم.' }],
      budget: 120,
      photo: '/storage/missing-photo.jpg',
      status: 'rejected',
      decision: { kind: 'rejected', at: '2026-10-30T12:00:00+03:00', reason: 'لا نصنع الزجاج المنفوخ بهذا الحجم حالياً.' },
      date: '2026-10-28T13:40:00+03:00',
    }),
  ];
}

// ---------------------------------------------------------------------------
// History for the log: decided requests from June 2026, generated the same way on every
// load. The week of Saturday 12 Sep 2026 is left without decisions on purpose, so the log's
// empty period can be reviewed.

const PEOPLE = ['مها العلي', 'يوسف حداد', 'رامي الخطيب', 'دانة السيد', 'عمر قطان', 'لينا مراد', 'باسل الحمصي', 'سلمى زين الدين', 'Omar Kassem', 'جود العظمة', 'فراس النوري', 'Rita Saade'];
const ORGANIZATIONS = [
  ['فندق الشام', 'hotel'], ['مقهى النوفرة', 'restaurant'], ['شركة سنا للاستشارات', 'company'],
  ['متجر بيت التراث', 'retailer'], ['جمعية أصدقاء دمشق', 'public'], ['مطعم ليالي الشرق', 'restaurant'], ['فندق بيت الوالي', 'hotel'],
];
const CITIES = ['دمشق', 'حلب', 'حمص', 'اللاذقية', 'بيروت', 'عمّان'];
// How a request that was not accepted ended: declined by the store («مرفوض») or ended by
// the customer or the inquiry («مغلق»).
const ENDINGS = [
  ['rejected', 'الكمية المطلوبة أكبر من قدرة الورشة في الموعد المطلوب.'],
  ['closed', null],
  ['rejected', null],
  ['closed', 'لم يوافق الزبون على السعر المعروض.'],
  ['rejected', 'المواد المطلوبة غير متوفرة حالياً.'],
  ['closed', 'لم يردّ الزبون على عرض السعر.'],
  ['rejected', 'التصميم المطلوب خارج ما تصنعه الورشة.'],
  ['closed', 'كان الزبون يستفسر فقط، ولم يطلب المتابعة.'],
];
const CUSTOM_WISHES = [
  'بنقش اسم العائلة',
  'بألوان أهدأ من الصورة',
  'بمقاس أكبر من المعروض في المتجر',
  'بإطار من خشب الجوز',
  'هدية تخرّج مع بطاقة باسم الخريجة',
];

// Ids the board's requests already use; the two kinds have separate tables, so they repeat across kinds only.
const CURRENT_IDS = { wholesale: [6, 7, 8, 9, 10, 11, 12], special_order: [33, 34, 35, 36, 38, 39, 40, 41] };

const DAY = 24 * 60 * 60 * 1000;
const EMPTY_WEEK = { from: Date.parse('2026-09-12T00:00:00+03:00'), to: Date.parse('2026-09-19T00:00:00+03:00') };

function seeded(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const roundTo = (value, step) => Math.max(step, Math.round(value / step) * step);
const isoAt = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');

function historyRequests() {
  const rand = seeded(244);
  const pickFrom = (list) => list[Math.floor(rand() * list.length)];
  const first = Date.parse('2026-06-02T11:00:00+03:00');
  const last = Date.parse('2026-12-08T15:00:00+03:00');
  const count = 37;
  const list = [];
  let customId = 4;
  let wholesaleId = 0;

  for (let index = 0; index < count; index += 1) {
    let decidedAt = first + Math.round(((last - first) * index) / (count - 1)) + Math.round(rand() * 6) * 3600000;
    if (decidedAt >= EMPTY_WEEK.from && decidedAt < EMPTY_WEEK.to) decidedAt = EMPTY_WEEK.to + 2 * DAY;
    const isWholesale = index % 4 === 1 || index % 7 === 3;
    const accepted = rand() < 0.72;
    const product = pickFrom(STAND_IN_PRODUCTS);
    const second = pickFrom(STAND_IN_PRODUCTS);
    const daysAgo = (PROTOTYPE_NOW.getTime() - decidedAt) / DAY;
    const receivedAt = decidedAt - (2 + Math.floor(rand() * 8)) * DAY;
    const person = pickFrom(PEOPLE);

    const fields = {
      customer: { name: person, email: `customer${index + 100}@example.com`, phone: `+963 9${Math.floor(10 + rand() * 89)} ${Math.floor(100 + rand() * 899)} ${Math.floor(100 + rand() * 899)}` },
      date: isoAt(receivedAt),
      photo: rand() < 0.4 ? product.image : null,
    };

    let price = 0;
    if (isWholesale) {
      const [organization, type] = pickFrom(ORGANIZATIONS);
      const quantityA = 10 + Math.floor(rand() * 60);
      const quantityB = rand() < 0.5 ? 6 + Math.floor(rand() * 30) : 0;
      const items = [{ product_id: product.id, quantity: quantityA, description: '' }];
      if (quantityB && second.id !== product.id) items.push({ product_id: second.id, quantity: quantityB, description: '' });
      price = roundTo(items.reduce((sum, item) => sum + STAND_IN_PRODUCTS[item.product_id - 1].price * item.quantity, 0) * 0.85, 50);
      wholesaleId += 1;
      while (CURRENT_IDS.wholesale.includes(wholesaleId)) wholesaleId += 1;
      Object.assign(fields, {
        id: wholesaleId,
        organization: { name: organization, type },
        contact: { name: person, phone: fields.customer.phone },
        items,
        budget: rand() < 0.6 ? { amount: roundTo(price * (0.8 + rand() * 0.3), 100), basis: 'total' } : null,
        delivery: { date: isoAt(decidedAt + (20 + Math.floor(rand() * 30)) * DAY).slice(0, 10), city: pickFrom(CITIES) },
        customizations: rand() < 0.5 ? ['logo'] : [],
        notes: '',
      });
    } else {
      const other = rand() < 0.25;
      price = roundTo((other ? 150 + rand() * 600 : product.price * (1.6 + rand() * 2)), 10);
      customId += 1;
      while (CURRENT_IDS.special_order.includes(customId)) customId += 1;
      Object.assign(fields, {
        id: customId,
        items: [{
          product_id: other ? null : product.id,
          quantity: 1,
          description: other ? 'قطعة أثاث صغيرة مطعّمة بالصدف حسب المقاسات المرسلة.' : `${productName(product, false)} ${pickFrom(CUSTOM_WISHES)}.`,
        }],
        budget: roundTo(price * (0.8 + rand() * 0.4), 10),
      });
    }

    if (accepted) {
      // Delivered two to four weeks after acceptance; the amount is recorded then (#263),
      // usually the agreed price, sometimes less. One in nine accepted requests was
      // cancelled by the admin before delivery (68).
      const deliveredAt = decidedAt + (14 + Math.floor(rand() * 14)) * DAY;
      const delivered = deliveredAt < PROTOTYPE_NOW.getTime() - DAY;
      const cancelled = !delivered && rand() < 0.2;
      const settled = rand() < 0.8 ? price : roundTo(price * 0.9, 10);
      Object.assign(fields, {
        status: cancelled ? 'cancelled' : delivered ? 'completed' : (daysAgo > 7 ? 'shipped' : 'processing'),
        decision: { kind: 'accepted', at: isoAt(decidedAt), price },
        payments: delivered ? [{ amount: settled, at: isoAt(deliveredAt) }] : [],
        ...(delivered ? { delivered_at: isoAt(deliveredAt) } : {}),
        ...(cancelled ? { cancellation: { at: isoAt(decidedAt + 4 * DAY), reason: rand() < 0.5 ? 'طلب الزبون الإلغاء قبل بدء التصنيع.' : null } } : {}),
      });
    } else {
      const [kind, reason] = pickFrom(ENDINGS);
      Object.assign(fields, {
        status: kind,
        decision: { kind, at: isoAt(decidedAt), reason },
      });
    }

    list.push(isWholesale ? wholesale(fields) : custom(fields));
  }
  return list;
}

// ---------------------------------------------------------------------------

/** Text the list search looks in. */
export function searchText(request) {
  return [
    request.customer?.name,
    request.customer?.email,
    request.organization?.name,
    request.notes,
    ...(request.items ?? []).flatMap((item) => [item.description, productName(item.product_id, false), productName(item.product_id, true)]),
    `#${request.id}`,
  ].filter(Boolean).join(' ').toLowerCase();
}

/**
 * @param filters `{ type: 'all'|'special_order'|'wholesale', search }`
 */
export function filterRequests(requests, filters) {
  const query = filters.search?.trim().toLowerCase() ?? '';
  return requests.filter((request) => {
    if (filters.type && filters.type !== 'all' && request.type_key !== filters.type) return false;
    if (query && !searchText(request).includes(query)) return false;
    return true;
  });
}

/** Counts in one pass: per type and per board column and tab, unread, and new-or-unread. */
export function countRequests(requests) {
  const counts = { all: requests.length, special_order: 0, wholesale: 0, unread: 0, attention: 0, before: 0, execution: 0 };
  for (const column of BOARD_COLUMNS) counts[column] = 0;
  for (const request of requests) {
    counts[request.type_key] += 1;
    const column = columnOf(request);
    if (column) {
      counts[column] += 1;
      counts[tabOf(request)] += 1;
    }
    if (request.unread) counts.unread += 1;
    if (request.unread || request.status === 'new') counts.attention += 1;
  }
  return counts;
}

/** Days from the prototype's "now" to the requested delivery date (negative when past). */
export function daysUntil(dateString) {
  if (!dateString) return null;
  const target = new Date(`${dateString}T12:00:00+03:00`);
  return Math.round((target - PROTOTYPE_NOW) / DAY);
}

/** A wholesale request on the board whose delivery date is within three weeks. */
export const deliverySoon = (request) => request.type_key === 'wholesale'
  && onBoard(request)
  && (daysUntil(request.delivery?.date) ?? Infinity) <= 21;

export function formatDate(iso, english, withTime = false) {
  if (!iso) return '';
  const date = new Date(iso.length === 10 ? `${iso}T12:00:00+03:00` : iso);
  return new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Damascus',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    ...(date.getFullYear() !== PROTOTYPE_NOW.getFullYear() ? { year: 'numeric' } : {}),
  }).format(date);
}

/** «قبل ساعتين», "2 h ago": relative to the prototype's "now". */
export function formatAge(iso, english) {
  const minutes = Math.max(1, Math.round((PROTOTYPE_NOW - new Date(iso)) / 60000));
  const rtf = new Intl.RelativeTimeFormat(english ? 'en' : 'ar-u-nu-latn', { numeric: 'auto', style: 'short' });
  if (minutes < 60) return rtf.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return rtf.format(-hours, 'hour');
  const days = Math.round(hours / 24);
  if (days < 14) return rtf.format(-days, 'day');
  return formatDate(iso, english);
}

export function formatMoney(amount, english) {
  if (amount === null || amount === undefined || amount === '') return null;
  // Matches the staff apps' formatCurrency: "6,000 $" in Arabic, "$6,000" in English.
  const number = Number(amount).toLocaleString('en-US', { maximumFractionDigits: 0 });
  return english ? `$${number}` : `${number} $`;
}

export const formatNumber = (value, english) => new Intl.NumberFormat(english ? 'en-US' : 'ar-SY-u-nu-latn').format(value);
