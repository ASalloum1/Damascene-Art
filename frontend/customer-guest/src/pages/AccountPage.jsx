import { clearCustomer, customerFetch, notifyCustomerChange } from '../api/customerAuth.js';
import { useState, useEffect } from 'react';
import { Package, Heart, Star, MapPin, LogOut, UserRound, KeyRound } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { Badge } from '../components/Badge.jsx';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { fieldErrorsFrom, readJson } from '../utils/customerApi.js';
import { fetchMyReviews } from '../api/reviewsApi.js';
import styles from './AccountPage.module.css';
import { lazy } from 'react';
import { createVariantPage } from '../prototype/createVariantPage.jsx';

const AR_LOCALE = 'ar-EG';

const STATS = [
  { icon: Package, label: 'طلباتي',   page: 'my-orders',  countKey: 'orders' },
  { icon: Heart,   label: 'المفضلة',  page: 'wishlist',   countKey: 'wishlist' },
  { icon: Star,    label: 'تقييماتي', page: 'my-reviews', countKey: 'reviews' },
  { icon: MapPin,  label: 'عناويني',  page: 'addresses',  countKey: 'addresses' },
];

const COUNT_REQUESTS = [
  { key: 'orders',    path: '/api/customers/orders',     pick: (d) => d?.data?.orders?.length ?? 0 },
  { key: 'wishlist',  path: '/api/customers/wish-lists', pick: (d) => d?.data?.wish_lists?.length ?? 0 },
  { key: 'addresses', path: '/api/customers/addresses',  pick: (d) => d?.data?.addresses?.length ?? 0 },
];

const EMPTY_COUNTS = { orders: null, wishlist: null, reviews: null, addresses: null };

const EMPTY_PROFILE = { first_name: '', last_name: '', email: '', phone: '', address: '' };
const EMPTY_PASSWORD = { current_password: '', password: '', password_confirmation: '' };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_LENGTH = 255;
const MIN_PASSWORD_LENGTH = 8;

// GET /api/customers/orders/latest returns the raw cart status; these mirror
// ApiPresenter::normalizeOrderStatus and orderStatusLabel in the backend.
const ORDER_STATUSES = [
  { values: ['new', 'pending'],               label: 'جديد',        variant: 'warning' },
  { values: ['processing', 'preparing'],      label: 'قيد التجهيز', variant: 'neutral' },
  { values: ['shipped'],                      label: 'تم الشحن',    variant: 'neutral' },
  { values: ['completed', 'delivered'],       label: 'تم التسليم',  variant: 'success' },
  { values: ['cancelled', 'canceled'],        label: 'ملغي',        variant: 'error' },
  { values: ['returned'],                     label: 'مرتجع',       variant: 'error' },
];

function orderStatus(status) {
  const key = String(status ?? '').trim().toLowerCase();
  return ORDER_STATUSES.find((s) => s.values.includes(key)) ?? ORDER_STATUSES[0];
}

const formatCount = (n) =>
  n === null || n === undefined ? '—' : Number(n).toLocaleString(AR_LOCALE);

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(AR_LOCALE, { year: 'numeric', month: 'long', day: 'numeric' });
}

function formatTotal(total) {
  const n = Number(total);
  if (Number.isNaN(n)) return '—';
  return `${n.toLocaleString(AR_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
}

function profileToForm(profile) {
  return {
    first_name: profile?.first_name ?? '',
    last_name: profile?.last_name ?? '',
    email: profile?.email ?? '',
    phone: profile?.phone ?? '',
    address: profile?.address ?? '',
  };
}

// The same rules as PortalController::updateProfile, checked before sending.
// The backend currently answers its own validation failures with a 500, so
// catching them here is the only way to tell the customer what is wrong.
function validateProfile(form) {
  const errors = {};
  if (!form.first_name.trim()) errors.first_name = 'الاسم الأول مطلوب';
  if (!form.last_name.trim()) errors.last_name = 'اسم العائلة مطلوب';
  if (!form.email.trim()) errors.email = 'البريد الإلكتروني مطلوب';
  else if (!EMAIL_PATTERN.test(form.email.trim())) errors.email = 'أدخل بريدًا إلكترونيًا صحيحًا';
  ['first_name', 'last_name', 'email', 'phone'].forEach((field) => {
    if (!errors[field] && form[field].length > MAX_LENGTH) errors[field] = 'القيمة أطول من المسموح';
  });
  return errors;
}

// The same rules as PortalController::updatePassword.
function validatePassword(form) {
  const errors = {};
  if (!form.current_password) errors.current_password = 'أدخل كلمة المرور الحالية';
  if (form.password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `كلمة المرور الجديدة يجب ألا تقل عن ${MIN_PASSWORD_LENGTH.toLocaleString(AR_LOCALE)} أحرف`;
  }
  if (form.password_confirmation !== form.password) {
    errors.password_confirmation = 'التأكيد لا يطابق كلمة المرور الجديدة';
  }
  return errors;
}

function FormStatus({ status }) {
  if (!status) return null;
  return (
    <p
      className={status.type === 'error' ? styles.formError : styles.formSuccess}
      role={status.type === 'error' ? 'alert' : 'status'}
    >
      {status.text}
    </p>
  );
}

// Variant A: the current page, unchanged (#250 prototype).
function AccountPageA({ onNavigate, onLogout }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [countsSettled, setCountsSettled] = useState(false);
  const loadingCounts = !countsSettled;

  const [recentOrders, setRecentOrders] = useState({ state: 'loading', items: [] });

  const [profile, setProfile] = useState(null);
  const [profileLoad, setProfileLoad] = useState('loading');
  const [profileForm, setProfileForm] = useState(EMPTY_PROFILE);
  const [profileErrors, setProfileErrors] = useState({});
  const [profileStatus, setProfileStatus] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwordForm, setPasswordForm] = useState(EMPTY_PASSWORD);
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordStatus, setPasswordStatus] = useState(null);
  const [savingPassword, setSavingPassword] = useState(false);

  // ── Stat counts ──
  useEffect(() => {
    const controller = new AbortController();

    const fetchCount = async ({ path, pick }) => {
      const response = await customerFetch(
        `${baseUrl}${path}`,
        buildRequestInit({ method: 'GET', signal: controller.signal }),
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return pick(await response.json());
    };

    const requests = [
      ...COUNT_REQUESTS.map((req) => ({ key: req.key, run: () => fetchCount(req) })),
      {
        key: 'reviews',
        // The same reviews «تقييماتي» lists: product reviews and store ratings.
        run: async () => {
          const mine = await fetchMyReviews(baseUrl, buildRequestInit, controller.signal);
          return mine.product_reviews.length + mine.store_reviews.length;
        },
      },
    ];

    Promise.allSettled(requests.map((req) => req.run())).then((results) => {
      if (controller.signal.aborted) return;
      const next = { ...EMPTY_COUNTS };
      results.forEach((result, i) => {
        const { key } = requests[i];
        if (result.status === 'fulfilled' && typeof result.value === 'number') {
          next[key] = result.value;
        } else {
          console.error(`AccountPage: ${key} count request failed`, result.reason);
        }
      });
      setCounts(next);
      setCountsSettled(true);
    });

    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  // ── Recent orders and profile ──
  useEffect(() => {
    const controller = new AbortController();
    const init = buildRequestInit({ method: 'GET', signal: controller.signal });

    (async () => {
      try {
        const response = await customerFetch(`${baseUrl}/api/customers/orders/latest`, init);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await readJson(response);
        const items = Array.isArray(data?.data?.orders) ? data.data.orders : [];
        setRecentOrders({ state: 'ready', items });
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('AccountPage: latest orders request failed', err);
        setRecentOrders({ state: 'error', items: [] });
      }
    })();

    (async () => {
      try {
        const response = await customerFetch(`${baseUrl}/api/customers/profile`, init);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await readJson(response);
        const loaded = data?.data?.profile ?? null;
        setProfile(loaded);
        setProfileForm(profileToForm(loaded));
        setProfileLoad('ready');
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('AccountPage: profile request failed', err);
        setProfileLoad('error');
      }
    })();

    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  const updateProfileField = (field) => (e) => {
    const { value } = e.target;
    setProfileForm((prev) => ({ ...prev, [field]: value }));
    setProfileErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const updatePasswordField = (field) => (e) => {
    const { value } = e.target;
    setPasswordForm((prev) => ({ ...prev, [field]: value }));
    setPasswordErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setProfileStatus(null);
    const errors = validateProfile(profileForm);
    setProfileErrors(errors);
    if (Object.keys(errors).length > 0) {
      setProfileStatus({ type: 'error', text: 'راجع الحقول المظللة ثم أعد المحاولة' });
      return;
    }

    setSavingProfile(true);
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/profile`,
        buildRequestInit({
          method: 'PUT',

          headers: { Accept: 'application/json' },
          body: JSON.stringify({
            first_name: profileForm.first_name.trim(),
            last_name: profileForm.last_name.trim(),
            email: profileForm.email.trim(),
            phone: profileForm.phone.trim(),
            address: profileForm.address.trim(),
          }),
        }),
      );
      const data = await readJson(response);

      if (response.ok) {
        const saved = data?.data?.profile ?? null;
        setProfile(saved);
        setProfileForm(profileToForm(saved));
        setProfileStatus({ type: 'success', text: 'تم حفظ معلوماتك الشخصية' });
      } else if (response.status === 422) {
        setProfileErrors(fieldErrorsFrom(data));
        setProfileStatus({ type: 'error', text: 'راجع الحقول المظللة ثم أعد المحاولة' });
      } else if (response.status === 401) {
        setProfileStatus({ type: 'error', text: 'انتهت جلستك، سجّل الدخول من جديد' });
      } else {
        // The backend also answers a taken email with a 500 today.
        console.error(`AccountPage: profile update failed with HTTP ${response.status}`);
        setProfileStatus({
          type: 'error',
          text: 'تعذّر حفظ التغييرات. إن غيّرت بريدك فربما يكون مستخدمًا في حساب آخر',
        });
      }
    } catch (err) {
      console.error('AccountPage: profile update request failed', err);
      setProfileStatus({ type: 'error', text: 'تعذّر الاتصال بالخادم، حاول مرة أخرى' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordStatus(null);
    const errors = validatePassword(passwordForm);
    setPasswordErrors(errors);
    if (Object.keys(errors).length > 0) {
      setPasswordStatus({ type: 'error', text: 'راجع الحقول المظللة ثم أعد المحاولة' });
      return;
    }

    setSavingPassword(true);
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/profile/password`,
        buildRequestInit({
          method: 'PUT',

          headers: { Accept: 'application/json' },
          body: JSON.stringify(passwordForm),
        }),
      );
      const data = await readJson(response);

      if (response.ok) {
        setPasswordForm(EMPTY_PASSWORD);
        setPasswordErrors({});
        setPasswordStatus({ type: 'success', text: 'تم تغيير كلمة المرور' });
        clearCustomer();
        notifyCustomerChange();
      } else if (response.status === 422) {
        const fieldErrors = fieldErrorsFrom(data);
        // A wrong current password comes back as a 422 with a message only.
        if (Object.keys(fieldErrors).length === 0 && /current password/i.test(data?.message ?? '')) {
          fieldErrors.current_password = 'كلمة المرور الحالية غير صحيحة';
        }
        setPasswordErrors(fieldErrors);
        setPasswordStatus({ type: 'error', text: 'لم تتغير كلمة المرور، راجع الحقول المظللة' });
      } else if (response.status === 401) {
        setPasswordStatus({ type: 'error', text: 'انتهت جلستك، سجّل الدخول من جديد' });
      } else {
        console.error(`AccountPage: password update failed with HTTP ${response.status}`);
        setPasswordStatus({ type: 'error', text: 'تعذّر تغيير كلمة المرور، حاول مرة أخرى' });
      }
    } catch (err) {
      console.error('AccountPage: password update request failed', err);
      setPasswordStatus({ type: 'error', text: 'تعذّر الاتصال بالخادم، حاول مرة أخرى' });
    } finally {
      setSavingPassword(false);
    }
  };

  const greeting = profile?.first_name ? `مرحباً، ${profile.first_name}` : 'مرحباً بك';
  const profileDisabled = profileLoad !== 'ready' || savingProfile;

  return (
    <div className={styles.page}>
      <SectionHeader title="حسابي" subtitle={greeting} />

      {/* ── Stat grid ── */}
      <div className={styles.statGrid}>
        {STATS.map((stat) => {
          const StatIcon = stat.icon;
          const rawCount = counts[stat.countKey];
          const showSkeleton = loadingCounts && rawCount === null;
          return (
            <div
              key={stat.countKey}
              className={styles.statCard}
              onClick={() => onNavigate?.(stat.page)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onNavigate?.(stat.page);
                }
              }}
            >
              <div className={styles.statIcon}>
                <StatIcon size={28} />
              </div>
              <p className={styles.statLabel}>{stat.label}</p>
              <p className={styles.statValue}>
                {showSkeleton ? (
                  <span className={styles.skeleton} aria-label="جاري التحميل">…</span>
                ) : (
                  formatCount(rawCount)
                )}
              </p>
            </div>
          );
        })}
      </div>

      {/* ── Recent orders ── */}
      <section className={styles.card} aria-labelledby="recent-orders-heading">
        <h3 id="recent-orders-heading" className={styles.cardHeading}>
          <Package size={18} />
          آخر الطلبات
        </h3>
        {recentOrders.state === 'loading' ? (
          <p className={styles.muted}>جاري تحميل الطلبات…</p>
        ) : recentOrders.state === 'error' ? (
          <p className={styles.formError} role="alert">تعذّر تحميل آخر الطلبات</p>
        ) : recentOrders.items.length === 0 ? (
          <p className={styles.muted}>لا توجد طلبات بعد</p>
        ) : (
          <ul className={styles.orderList} aria-label="آخر الطلبات">
            {recentOrders.items.map((order) => {
              const status = orderStatus(order.status);
              return (
                <li key={order.id} className={styles.orderRow}>
                  <span className={styles.orderId}>{order.order_number ?? `#${order.id}`}</span>
                  <span className={styles.orderDate}>{formatDate(order.created_at)}</span>
                  <span className={styles.orderTotal}>{formatTotal(order.total_price)}</span>
                  <Badge text={status.label} variant={status.variant} />
                  <button
                    type="button"
                    className={styles.trackBtn}
                    onClick={() => onNavigate?.('tracking', { orderId: order.id })}
                  >
                    تتبع ←
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ── Profile ── */}
      <section className={styles.card} aria-labelledby="profile-heading">
        <h3 id="profile-heading" className={styles.cardHeading}>
          <UserRound size={18} />
          المعلومات الشخصية
        </h3>
        {profileLoad === 'error' ? (
          <p className={styles.formError} role="alert">تعذّر تحميل معلوماتك الشخصية، حدّث الصفحة وحاول مرة أخرى</p>
        ) : null}
        <form onSubmit={handleProfileSubmit} noValidate>
          <div className={styles.twoCol}>
            <InputField
              label="الاسم الأول"
              name="first_name"
              autoComplete="given-name"
              value={profileForm.first_name}
              onChange={updateProfileField('first_name')}
              error={profileErrors.first_name}
              disabled={profileDisabled}
              required
            />
            <InputField
              label="اسم العائلة"
              name="last_name"
              autoComplete="family-name"
              value={profileForm.last_name}
              onChange={updateProfileField('last_name')}
              error={profileErrors.last_name}
              disabled={profileDisabled}
              required
            />
            <InputField
              label="البريد الإلكتروني"
              name="email"
              type="email"
              autoComplete="email"
              value={profileForm.email}
              onChange={updateProfileField('email')}
              error={profileErrors.email}
              disabled={profileDisabled}
              required
            />
            <InputField
              label="الهاتف"
              name="phone"
              type="tel"
              autoComplete="tel"
              value={profileForm.phone}
              onChange={updateProfileField('phone')}
              error={profileErrors.phone}
              disabled={profileDisabled}
            />
            <div className={styles.fullRow}>
              <InputField
                label="العنوان"
                name="address"
                autoComplete="street-address"
                value={profileForm.address}
                onChange={updateProfileField('address')}
                error={profileErrors.address}
                disabled={profileDisabled}
              />
            </div>
          </div>
          <FormStatus status={profileStatus} />
          <div className={styles.formActions}>
            <Button
              type="submit"
              variant="primary"
              loading={savingProfile}
              disabled={profileLoad !== 'ready'}
            >
              حفظ التغييرات
            </Button>
          </div>
        </form>
      </section>

      {/* ── Password ── */}
      <section className={styles.card} aria-labelledby="password-heading">
        <h3 id="password-heading" className={styles.cardHeading}>
          <KeyRound size={18} />
          تغيير كلمة المرور
        </h3>
        <form onSubmit={handlePasswordSubmit} noValidate>
          <div className={styles.twoCol}>
            <div className={styles.fullRow}>
              <InputField
                label="كلمة المرور الحالية"
                name="current_password"
                type="password"
                autoComplete="current-password"
                value={passwordForm.current_password}
                onChange={updatePasswordField('current_password')}
                error={passwordErrors.current_password}
                disabled={savingPassword}
                required
              />
            </div>
            <InputField
              label="كلمة المرور الجديدة"
              name="password"
              type="password"
              autoComplete="new-password"
              value={passwordForm.password}
              onChange={updatePasswordField('password')}
              error={passwordErrors.password}
              hint={`${MIN_PASSWORD_LENGTH.toLocaleString(AR_LOCALE)} أحرف على الأقل`}
              disabled={savingPassword}
              required
            />
            <InputField
              label="تأكيد كلمة المرور الجديدة"
              name="password_confirmation"
              type="password"
              autoComplete="new-password"
              value={passwordForm.password_confirmation}
              onChange={updatePasswordField('password_confirmation')}
              error={passwordErrors.password_confirmation}
              disabled={savingPassword}
              required
            />
          </div>
          <FormStatus status={passwordStatus} />
          <div className={styles.formActions}>
            <Button type="submit" variant="outline" loading={savingPassword}>
              تغيير كلمة المرور
            </Button>
          </div>
        </form>
      </section>

      {/* ── Logout ── */}
      <div className={styles.logoutRow}>
        <Button
          variant="outline"
          icon={<LogOut size={16} />}
          onClick={onLogout}
        >
          تسجيل الخروج
        </Button>
      </div>
    </div>
  );
}

// PROTOTYPE ONLY (#250): ?variant=A|B|C picks the design; the switcher shows in development.
const AccountPageVariants = createVariantPage('account', [
  { key: 'A', name: { ar: 'البطاقات الحالية', en: 'Current cards' }, Component: AccountPageA },
  { key: 'B', name: { ar: 'ملف وعمود جانبي', en: 'Profile with side column' }, Component: lazy(() => import('./prototype-250/account/AccountB.jsx')) },
  { key: 'C', name: { ar: 'تبويبات', en: 'Tabs' }, Component: lazy(() => import('./prototype-250/account/AccountC.jsx')) },
], { states: true });

export function AccountPage(props) {
  return <AccountPageVariants {...props} />;
}

export default AccountPage;
