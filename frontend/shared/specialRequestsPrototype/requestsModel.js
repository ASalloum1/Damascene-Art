// PROTOTYPE ONLY (#244). Stand-in special and wholesale requests for the staff
// variants, shaped like `BackofficeService::mapMessage` plus the fields the server
// does not return yet (budget, options, photo) and the proposed wholesale fields
// (wholesaleFields.js). Nothing here is read from or written to the server.

export const STATUSES = ['new', 'in_progress', 'replied', 'closed'];

export const STATUS_META = {
  new: { ar: 'جديد', en: 'New', badge: 'info' },
  in_progress: { ar: 'قيد المعالجة', en: 'In progress', badge: 'warning' },
  replied: { ar: 'تم الرد', en: 'Replied', badge: 'success' },
  closed: { ar: 'مغلق', en: 'Closed', badge: 'default' },
};

export const TYPE_META = {
  special_order: { ar: 'طلب خاص', en: 'Special order', short: { ar: 'خاص', en: 'Special' } },
  wholesale: { ar: 'طلب جملة', en: 'Wholesale', short: { ar: 'جملة', en: 'Wholesale' } },
};

export const statusLabel = (status, english) => STATUS_META[status]?.[english ? 'en' : 'ar'] ?? status;
export const typeLabel = (type, english) => TYPE_META[type]?.[english ? 'en' : 'ar'] ?? type;

/** «طلب جملة #12», "Wholesale #12": the two kinds live in separate tables, so ids repeat. */
export const requestReference = (request, english) => `${typeLabel(request.type_key, english)} #${request.id}`;

// The prototype's "now", so relative dates and the deadline flag stay stable.
export const PROTOTYPE_NOW = new Date('2026-12-10T18:00:00+03:00');

const special = (fields) => ({
  kind: 'special-order',
  type_key: 'special_order',
  key: `special_order-${fields.id}`,
  store_id: null,
  store: null,
  support_conversation: null,
  reply: null,
  ...fields,
});

const wholesale = (fields) => ({
  kind: 'wholesale',
  type_key: 'wholesale',
  key: `wholesale-${fields.id}`,
  store_id: null,
  store: null,
  support_conversation: null,
  reply: null,
  ...fields,
});

/** Fresh copy on every call: the in-memory store mutates its own list. */
export function buildStandInRequests() {
  return [
    wholesale({
      id: 12,
      customer: { name: 'سامر خوري', email: 'samer.khoury@example.com' },
      organization: { name: 'فندق الياسمين', type: 'hotel' },
      contact: { name: 'سامر خوري', phone: '+963 944 123 456' },
      items: [
        { product_id: 4, quantity: 40, note: 'للممرات والردهة' },
        { product_id: 3, quantity: 25, note: '' },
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
    special({
      id: 41,
      customer: { name: 'رنا الحلبي', email: 'rana.halabi@example.com' },
      category: 'فسيفساء / موزاييك',
      variants: 'أزرق وذهبي، نقشة هندسية',
      dimensions: '60×40 سم',
      budget: 450,
      description: 'مرآة فسيفساء لمدخل البيت بإطار عريض. أريد النقشة مثل الصورة لكن بألوان أهدأ، وتعليقاً أفقياً.',
      photo: '/storage/mosaic-mirror.jpg',
      status: 'new',
      unread: true,
      date: '2026-12-10T11:05:00+03:00',
    }),
    wholesale({
      id: 11,
      customer: { name: 'ليلى نسيم', email: 'layla@naseem-gifts.example.com' },
      organization: { name: 'شركة نسيم للهدايا', type: 'company' },
      contact: { name: 'ليلى نسيم', phone: '+961 70 555 210' },
      items: [
        { product_id: 2, quantity: 120, note: 'حفر شعار الشركة على الغطاء' },
        { product_id: 7, quantity: 120, note: '' },
      ],
      budget: { amount: 35, basis: 'unit' },
      delivery: { date: '2027-02-05', city: 'بيروت' },
      customizations: ['logo', 'gift_wrap', 'card'],
      notes: 'هدايا رمضان لعملاء الشركة. نحتاج عينة واحدة قبل التصنيع الكامل.',
      photo: '/storage/wooden-box.jpg',
      status: 'in_progress',
      unread: false,
      support_conversation: { id: 21, status: 'open', unread: 2 },
      date: '2026-12-08T09:30:00+03:00',
    }),
    special({
      id: 40,
      customer: { name: 'أحمد الشامي', email: 'ahmad.shami@example.com' },
      category: 'خشب مطعّم بالصدف',
      variants: 'خشب جوز، صدف أبيض',
      dimensions: '120×45 سم',
      budget: 900,
      description: 'طاولة جانبية مطعّمة بالصدف، بأرجل قابلة للفك من أجل الشحن.',
      photo: '/storage/wooden-box.jpg',
      status: 'in_progress',
      unread: false,
      support_conversation: { id: 18, status: 'open', unread: 0 },
      date: '2026-12-07T14:12:00+03:00',
    }),
    wholesale({
      id: 10,
      customer: { name: 'مازن العطار', email: 'mazen@beitjeddi.example.com' },
      organization: { name: 'مطعم بيت جدي', type: 'restaurant' },
      contact: { name: 'مازن العطار', phone: '+963 933 870 004' },
      items: [
        { category: 'نحاسيات', quantity: 60, note: 'صواني تقديم وأباريق بأحجام مختلفة' },
        { category: 'فسيفساء / موزاييك', quantity: 12, note: 'سطوح طاولات دائرية بقطر 70 سم' },
      ],
      budget: null,
      delivery: { date: '2026-12-28', city: 'حلب' },
      customizations: [],
      notes: 'الافتتاح آخر الشهر، نحتاج معرفة ما يمكن تسليمه قبل الموعد.',
      photo: null,
      status: 'new',
      unread: false,
      date: '2026-12-09T19:20:00+03:00',
    }),
    special({
      id: 39,
      customer: { name: 'Sara Haddad', email: 'sara.haddad@example.com' },
      category: 'بروكار حريري',
      variants: 'Burgundy and gold, damask rose pattern',
      dimensions: '',
      budget: 300,
      description: 'Two cushion covers and a table runner in silk brocade to match an old family piece. Photo of the original attached.',
      photo: '/storage/wall-hanging.jpg',
      status: 'new',
      unread: true,
      date: '2026-12-09T08:44:00+03:00',
    }),
    wholesale({
      id: 9,
      customer: { name: 'هبة منصور', email: 'heba@arabesque.example.com' },
      organization: { name: 'متجر أرابيسك', type: 'retailer' },
      contact: { name: 'هبة منصور', phone: '+962 79 640 3381' },
      items: [
        { product_id: 1, quantity: 30, note: '' },
        { product_id: 5, quantity: 50, note: 'ألوان متنوعة' },
      ],
      budget: { amount: 3500, basis: 'total' },
      delivery: { date: '2027-01-10', city: 'عمّان' },
      customizations: [],
      notes: 'طلب أولي لمتجرنا، ونرغب في اتفاق توريد دوري إن ناسبتنا الأسعار.',
      photo: null,
      status: 'replied',
      unread: false,
      reply: 'أرسلنا عرض الأسعار بالبريد، مع مدة التصنيع لكل منتج.',
      date: '2026-12-05T12:00:00+03:00',
    }),
    special({
      id: 38,
      customer: { name: 'نور قباني', email: 'nour.qabbani@example.com' },
      category: 'نحاسيات',
      variants: 'نحاس أحمر، نقش يدوي',
      dimensions: 'قطر 50 سم',
      budget: 250,
      description: 'صينية نحاسية منقوش عليها اسم العائلة بالخط الثلث، هدية زواج.',
      photo: null,
      status: 'replied',
      unread: false,
      reply: 'التصميم ممكن، والتسليم خلال 3 أسابيع من تأكيد الطلب.',
      date: '2026-12-03T17:25:00+03:00',
    }),
    wholesale({
      id: 7,
      customer: { name: 'وسيم داود', email: 'w.dawood@culture.example.com' },
      organization: { name: 'مديرية الثقافة', type: 'public' },
      contact: { name: 'وسيم داود', phone: '+963 11 221 9087' },
      items: [{ product_id: 8, quantity: 200, note: 'هدايا ضيوف المهرجان' }],
      budget: { amount: 18000, basis: 'total' },
      delivery: { date: '2026-11-25', city: 'دمشق' },
      customizations: ['card'],
      notes: '',
      photo: '/storage/gift-basket.jpg',
      status: 'closed',
      unread: false,
      reply: 'تم الاتفاق وتحويله إلى طلب.',
      date: '2026-11-02T10:10:00+03:00',
    }),
    special({
      id: 35,
      customer: { name: 'كريم يوسف', email: 'karim.youssef@example.com' },
      category: 'زجاج منفوخ',
      variants: 'أخضر زيتوني',
      dimensions: 'ارتفاع 30 سم',
      budget: 120,
      description: 'مزهرية زجاج منفوخ بفوهة واسعة.',
      photo: '/storage/missing-photo.jpg',
      status: 'closed',
      unread: false,
      reply: 'اعتذر الزبون بعد معرفة مدة التصنيع.',
      date: '2026-10-28T13:40:00+03:00',
    }),
  ];
}

/** Text the list search looks in. */
export function searchText(request) {
  return [
    request.customer?.name,
    request.customer?.email,
    request.organization?.name,
    request.category,
    request.description,
    request.notes,
    `#${request.id}`,
  ].filter(Boolean).join(' ').toLowerCase();
}

/**
 * @param filters `{ type: 'all'|'special_order'|'wholesale', status: 'all'|'open'|status, search, unreadOnly }`
 */
export function filterRequests(requests, filters) {
  const query = filters.search?.trim().toLowerCase() ?? '';
  return requests.filter((request) => {
    if (filters.type && filters.type !== 'all' && request.type_key !== filters.type) return false;
    if (filters.status === 'open' && request.status === 'closed') return false;
    if (filters.status && !['all', 'open'].includes(filters.status) && request.status !== filters.status) return false;
    if (filters.unreadOnly && !request.unread) return false;
    if (query && !searchText(request).includes(query)) return false;
    return true;
  });
}

/** Counts in one pass: per type, per status, unread, and new-or-unread («تحتاج انتباهاً»). */
export function countRequests(requests) {
  const counts = {
    all: requests.length,
    special_order: 0,
    wholesale: 0,
    unread: 0,
    attention: 0,
    open: 0,
    new: 0,
    in_progress: 0,
    replied: 0,
    closed: 0,
  };
  for (const request of requests) {
    counts[request.type_key] += 1;
    counts[request.status] += 1;
    if (request.unread) counts.unread += 1;
    if (request.unread || request.status === 'new') counts.attention += 1;
    if (request.status !== 'closed') counts.open += 1;
  }
  return counts;
}

const DAY = 24 * 60 * 60 * 1000;

/** Days from the prototype's "now" to the requested delivery date (negative when past). */
export function daysUntil(dateString) {
  if (!dateString) return null;
  const target = new Date(`${dateString}T12:00:00+03:00`);
  return Math.round((target - PROTOTYPE_NOW) / DAY);
}

/** An open wholesale request whose delivery date is within three weeks. */
export const deliverySoon = (request) => request.type_key === 'wholesale'
  && request.status !== 'closed'
  && (daysUntil(request.delivery?.date) ?? Infinity) <= 21;

export function formatDate(iso, english, withTime = false) {
  if (!iso) return '';
  const date = new Date(iso.length === 10 ? `${iso}T12:00:00+03:00` : iso);
  return new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', {
    day: 'numeric',
    month: 'short',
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
