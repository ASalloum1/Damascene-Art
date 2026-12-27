// What the users page says about an account: the roles in plain words, and what happens when one is stopped. Every
// sentence here is something the server does (AccountDisableImpactTest). No markup.
import { workGroups } from '../../../../../shared/home/homeModel.mjs';
import { toLatinNum } from '../../../../../shared/ui/latin.mjs';

export const ROLES = {
  admin: ['مدير المتاجر', 'Stores Manager'],
  'online-manager': ['مدير متجر إلكتروني', 'Online manager'],
  'store-manager': ['مدير متجر', 'Store manager'],
  customers: ['عميل', 'Customer'],
};
export const TEAM = Object.keys(ROLES).filter((role) => role !== 'customers');

/** What somebody with this role can open. */
export const ABILITIES = {
  admin: [
    'يصل إلى كل شيء: المتاجر والمنتجات والطلبات والخزائن، وحسابات كل المستخدمين.',
    'Opens everything: stores, products, orders and tills, and every account.',
  ],
  'online-manager': [
    'يدير المتجر الإلكتروني: طلبات العملاء وشحنها، والمنتجات المعروضة، والتقييمات والكوبونات ورسائل العملاء، وخزينة الأونلاين.',
    'Runs the online store: customer orders and their shipping, the products on sale, reviews, coupons and customer messages, and the online till.',
  ],
  'store-manager': [
    'يدير متجراً واحداً: البيع الحضوري والإرجاعات، والمخزون والتحويلات، وتجهيز طلبات الأونلاين، والخزينة والمصاريف. لا يرى أرقام بقية المتاجر.',
    'Runs one store: sales and returns at the counter, stock and transfers, preparing online orders, the till and expenses. Does not see the figures of other stores.',
  ],
  customers: [
    'يشتري من الموقع ويتابع طلباته. لا يدخل لوحات الموظفين.',
    'Buys on the site and follows their orders. Cannot open the staff panels.',
  ],
};

/** An account of the server as the page reads it. */
export const accountRow = (user) => ({
  id: user.id,
  firstName: user.first_name || '',
  lastName: user.last_name || '',
  fullName: user.full_name || `${user.first_name || ''} ${user.last_name || ''}`.trim(),
  email: user.email,
  phone: user.phone || '',
  roleKey: user.role,
  statusKey: user.status,
  storeManagerId: user.store_manager_id ?? null,
  storeId: user.store?.id ?? null,
  store: user.store?.name || '',
  registeredAt: user.registered_at,
  lastActive: user.last_active_at,
  noDefectRefusals: user.no_defect_refusals ?? 0,
});

/**
 * @param {{ key: 'registeredAt'|'lastActive'|'noDefectRefusals', direction: 'asc'|'desc' } | null} sort — null: by role, then by name
 */
export function inOrder(users, sort, lang) {
  const byName = (a, b) => a.fullName.localeCompare(b.fullName, lang);
  if (!sort) return users.toSorted((a, b) => TEAM.indexOf(a.roleKey) - TEAM.indexOf(b.roleKey) || byName(a, b));
  // Whoever never signed in counts as the longest ago.
  const value = (user) => (sort.key === 'noDefectRefusals' ? user.noDefectRefusals : Date.parse(user[sort.key] ?? '') || 0);
  const turn = sort.direction === 'desc' ? -1 : 1;
  // Accounts of the same moment follow their numbers, so the other direction is the same list turned round.
  return users.toSorted((a, b) => turn * (value(a) - value(b) || a.id - b.id));
}

const HOMES = { 'store-manager': 'branch', 'online-manager': 'online' };

/** The kinds of work that wait for this manager now, as their own home page names them. */
export const waitingWork = (user, impact) => (impact?.waiting ? workGroups(HOMES[user.roleKey], { counts: impact.waiting }).filter(({ total }) => total > 0) : []);

/**
 * What stopping this account does, one line each.
 *
 * @param {{ roleKey: string, storeId: number | null }} user
 * @param {{ open_sessions: number, paired_phones: number, waiting: object | null } | null} impact — null until it is here, or when it could not load
 * @param {string} store — its name, as the page writes it
 */
export function disableLines(user, impact, store, english) {
  const tx = (ar, en) => (english ? en : ar);
  const lines = [
    impact?.open_sessions
      ? tx(`يُسجَّل خروجه من كل جهاز في الحال (جلساته المفتوحة الآن: ${toLatinNum(impact.open_sessions)}).`, `They are signed out of every device at once (open sessions now: ${impact.open_sessions}).`)
      : tx('يُسجَّل خروجه من كل جهاز في الحال.', 'They are signed out of every device at once.'),
    tx('لا يستطيع الدخول حتى تفعّل الحساب من جديد.', 'They cannot sign in until you enable the account again.'),
  ];
  if (impact?.paired_phones) {
    lines.push(tx(
      `تنفصل الهواتف المقترنة بصندوق البيع (عددها الآن: ${toLatinNum(impact.paired_phones)})، ويلزم ربطها من جديد بعد التفعيل.`,
      `Phones paired with the till are cut off (now: ${impact.paired_phones}), and must be paired again afterwards.`,
    ));
  }
  if (user.roleKey === 'customers') lines.push(tx('طلباته الجارية تبقى كما هي.', 'Their open orders go on as they are.'));
  if (user.storeId && HOMES[user.roleKey]) {
    lines.push(tx(
      `يبقى ${store} باسمه، ولا أحد غيره يستطيع فتح صفحاته حتى تعيّن له مديراً آخر.`,
      `${store} stays under their name, and nobody else can open its pages until you give it another manager.`,
    ));
  }
  return lines;
}

/**
 * What saving the form does beyond its fields, by the field that causes it.
 *
 * @param {object | null} user — the account before the change, null for a new one
 * @param {{ role: string, status: string, storeId: string }} form
 * @param {Array<{ id, name, manager }>} stores
 */
export function saveEffects(user, form, stores, english) {
  const tx = (ar, en) => (english ? en : ar);
  const effects = { role: [], status: [], storeId: [] };
  const leaves = user?.storeId && (form.role !== user.roleKey || (form.role === 'store-manager' && form.storeId !== String(user.storeId)));
  if (user && form.role && form.role !== user.roleKey) {
    effects.role.push(tx('يُسجَّل خروجه من كل جهاز عند الحفظ.', 'Saving signs them out of every device.'));
    // A branch manager keeps the branch until it is cleared when they are to run the online store: the server refuses that.
    if (leaves && !(user.roleKey === 'store-manager' && form.role === 'online-manager')) effects.role.push(tx(`يبقى ${user.store} بلا مدير.`, `${user.store} is left without a manager.`));
  } else if (leaves) {
    effects.storeId.push(tx(`يبقى ${user.store} بلا مدير.`, `${user.store} is left without a manager.`));
  }
  if (user && form.status === 'disabled' && user.statusKey !== 'disabled') {
    effects.status.push(tx('يُسجَّل خروجه من كل جهاز عند الحفظ، ولا يستطيع الدخول.', 'Saving signs them out of every device, and they cannot sign in.'));
  }
  const manager = form.role === 'store-manager' && form.storeId ? stores.find(({ id }) => String(id) === form.storeId)?.manager : null;
  if (manager && manager.store_manager_id !== user?.storeManagerId) {
    effects.storeId.push(tx(`يديره الآن ${manager.name}، ويصبح بلا متجر بعد الحفظ.`, `${manager.name} runs it now, and is left without a store after saving.`));
  }
  return effects;
}
