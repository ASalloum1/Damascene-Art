// «حسابي», variant B (#250 prototype): profile with a side column. The identity and
// the account shortcuts sit in a start-side column; the main column holds the recent
// orders, the personal details (read first, edited in place) and the password.
import { useState } from 'react';
import {
  ChevronLeft, ChevronRight, Heart, KeyRound, LogOut, Mail, MapPin, Package, Pencil, Phone, Star, Truck, UserRound,
} from 'lucide-react';
import { Badge } from '../../../components/Badge.jsx';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { formatDate, formatMoney, formatNumber, orderStatus, useAccountLanguage } from '../format.js';
import { ACCOUNT_COPY, PROFILE_AUTOCOMPLETE, PROFILE_FIELDS } from './accountCopy.js';
import {
  EMPTY_COUNTS, initialsOf, useAccountCounts, useLatestOrders, usePasswordChange, useProfile,
} from './useAccountData.js';
import '../accountSurface.css';
import styles from './AccountB.module.css';

const SHORTCUTS = [
  { key: 'orders', page: 'my-orders', icon: Package },
  { key: 'wishlist', page: 'wishlist', icon: Heart },
  { key: 'reviews', page: 'my-reviews', icon: Star },
  { key: 'addresses', page: 'addresses', icon: MapPin },
];
const ZERO_COUNTS = { orders: 0, wishlist: 0, reviews: 0, addresses: 0 };
const LTR_FIELDS = new Set(['email', 'phone']);

function StatusLine({ status, t }) {
  if (!status) return null;
  return (
    <p className={status.type === 'error' ? styles.statusError : styles.statusSuccess} role={status.type === 'error' ? 'alert' : 'status'}>
      {t.status[status.code]}
    </p>
  );
}

export default function AccountB({ onNavigate, onLogout }) {
  const { lang, english, theme, dir } = useAccountLanguage();
  const t = ACCOUNT_COPY[lang];
  const forced = usePrototypeState();
  const live = useAccountCounts();
  const liveOrders = useLatestOrders();
  const profile = useProfile();
  const password = usePasswordChange();
  const [editing, setEditing] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  const counts = forced === 'empty' ? ZERO_COUNTS : forced ? EMPTY_COUNTS : live.counts;
  const countsLoading = forced === 'loading' || (!forced && !live.settled);
  const orders = forced === 'loading' ? { state: 'loading', items: [] }
    : forced === 'error' ? { state: 'error', items: [] }
      : forced === 'empty' ? { state: 'ready', items: [] } : liveOrders;
  const profileLoad = forced === 'loading' ? 'loading' : forced === 'error' ? 'error' : profile.load;
  const person = profileLoad === 'ready' ? profile.profile : null;
  const fullName = [person?.first_name, person?.last_name].filter(Boolean).join(' ');
  const Forward = english ? ChevronRight : ChevronLeft;

  const startEdit = () => {
    profile.reset();
    setEditing(true);
  };
  const cancelEdit = () => {
    profile.reset();
    setEditing(false);
  };
  const saveProfile = async (event) => {
    event.preventDefault();
    if (await profile.submit()) setEditing(false);
  };
  const togglePassword = () => {
    password.reset();
    setPasswordOpen((open) => !open);
  };
  const savePassword = (event) => {
    event.preventDefault();
    password.submit();
  };

  return (
    <div className={`account-surface ${styles.surface}`} lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        <h1 className={styles.title}>{t.title}</h1>

        <div className={styles.layout}>
          <aside className={styles.identity} aria-label={t.profile}>
            <div className={styles.person}>
              <div className={styles.monogram} aria-hidden="true">
                {person ? initialsOf(person) || <UserRound size={28} /> : <UserRound size={28} />}
              </div>
              {profileLoad === 'loading' ? (
                <div className={styles.personSkeleton} aria-label={t.loading}>
                  <Skeleton width="70%" height={18} />
                  <Skeleton width="90%" />
                </div>
              ) : (
                <div className={styles.personText}>
                  <p className={styles.name}>{fullName || t.greeting('')}</p>
                  {person?.email ? (
                    <p className={styles.contact}>
                      <Mail size={15} aria-hidden="true" />
                      <bdi dir="ltr">{person.email}</bdi>
                    </p>
                  ) : null}
                  {person?.phone ? (
                    <p className={styles.contact}>
                      <Phone size={15} aria-hidden="true" />
                      <bdi dir="ltr" className="tabular">{person.phone}</bdi>
                    </p>
                  ) : null}
                </div>
              )}
            </div>

            <nav aria-label={t.shortcutsLabel}>
              <ul className={styles.shortcuts}>
                {SHORTCUTS.map(({ key, page, icon }) => {
                  const Icon = icon;
                  const count = counts[key];
                  return (
                    <li key={key}>
                      <button type="button" className={styles.shortcut} onClick={() => onNavigate?.(page)}>
                        <Icon size={18} aria-hidden="true" className={styles.shortcutIcon} />
                        <span className={styles.shortcutLabel}>{t.shortcuts[key]}</span>
                        <span className={`${styles.count} tabular`}>
                          {countsLoading && count === null ? (
                            <Skeleton width={20} height={14} />
                          ) : count === null ? (
                            <span className={styles.countMissing}>{t.countUnavailable}</span>
                          ) : formatNumber(count, lang)}
                        </span>
                        <Forward size={16} aria-hidden="true" className={styles.chevron} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <button type="button" className={styles.signOut} onClick={onLogout}>
              <LogOut size={17} aria-hidden="true" />
              {t.signOut}
            </button>
          </aside>

          <div className={styles.main}>
            <section className={styles.section} aria-labelledby="account-b-orders">
              <div className={styles.sectionHead}>
                <h2 id="account-b-orders" className={styles.sectionTitle}>{t.recentOrders}</h2>
                <button type="button" className={styles.textLink} onClick={() => onNavigate?.('my-orders')}>
                  {t.allOrders}
                  <Forward size={16} aria-hidden="true" />
                </button>
              </div>

              {orders.state === 'loading' ? (
                <div className={styles.rowsSkeleton} role="status" aria-label={t.ordersLoading}>
                  <Skeleton variant="row" count={3} height={44} />
                </div>
              ) : orders.state === 'error' ? (
                <p className={styles.statusError} role="alert">{t.ordersError}</p>
              ) : orders.items.length === 0 ? (
                <div className={styles.emptyOrders}>
                  <p className={styles.emptyTitle}>{t.ordersEmpty}</p>
                  <p className={styles.muted}>{t.ordersEmptyHint}</p>
                  <Button variant="outline" size="sm" className={styles.outlineButton} onClick={() => onNavigate?.('shop')}>
                    {t.browseShop}
                  </Button>
                </div>
              ) : (
                <ul className={styles.orders}>
                  {orders.items.map((order) => {
                    const status = orderStatus(order.status);
                    return (
                      <li key={order.id} className={styles.orderRow}>
                        <bdi className={`${styles.orderNumber} tabular`}>{order.order_number ?? `#${order.id}`}</bdi>
                        <span className={styles.orderMeta}>
                          {formatDate(order.created_at, lang)}
                          {order.items_count ? <span className={styles.dot}>{t.items(order.items_count)}</span> : null}
                        </span>
                        <span className={`${styles.orderTotal} tabular`}>{formatMoney(order.total_price, lang)}</span>
                        <span className={styles.orderStatus}><Badge text={status[lang]} variant={status.tone} /></span>
                        <button
                          type="button"
                          className={styles.track}
                          onClick={() => onNavigate?.('tracking', { orderId: order.id })}
                          aria-label={`${t.trackOrder} ${order.order_number ?? order.id}`}
                        >
                          <Truck size={16} aria-hidden="true" />
                          {t.track}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className={styles.section} aria-labelledby="account-b-profile">
              <div className={styles.sectionHead}>
                <h2 id="account-b-profile" className={styles.sectionTitle}>{t.profile}</h2>
                {!editing && profileLoad === 'ready' ? (
                  <Button variant="outline" size="sm" className={styles.outlineButton} icon={<Pencil size={14} />} onClick={startEdit}>
                    {t.edit}
                  </Button>
                ) : null}
              </div>

              {profileLoad === 'error' ? (
                <p className={styles.statusError} role="alert">{t.profileLoadError}</p>
              ) : profileLoad === 'loading' ? (
                <div className={styles.rowsSkeleton} aria-label={t.loading}>
                  <Skeleton variant="row" count={4} height={20} />
                </div>
              ) : editing ? (
                <form onSubmit={saveProfile} noValidate>
                  <div className={styles.formGrid}>
                    {PROFILE_FIELDS.map((field) => (
                      <div key={field} className={field === 'address' ? styles.fullRow : undefined}>
                        <InputField
                          label={t.fields[field]}
                          name={field}
                          type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
                          autoComplete={PROFILE_AUTOCOMPLETE[field]}
                          dir={LTR_FIELDS.has(field) ? 'ltr' : undefined}
                          value={profile.form[field]}
                          onChange={(event) => profile.setField(field, event.target.value)}
                          error={profile.errors[field] ? t.fieldErrors[profile.errors[field]] : undefined}
                          disabled={profile.saving}
                          required={['first_name', 'last_name', 'email'].includes(field)}
                        />
                      </div>
                    ))}
                  </div>
                  <StatusLine status={profile.status} t={t} />
                  <div className={styles.actions}>
                    <Button type="submit" variant="primary" loading={profile.saving}>{t.save}</Button>
                    <Button variant="ghost" onClick={cancelEdit} disabled={profile.saving}>{t.cancel}</Button>
                  </div>
                </form>
              ) : (
                <>
                  <dl className={styles.details}>
                    {PROFILE_FIELDS.map((field) => (
                      <div key={field} className={styles.detail}>
                        <dt>{t.fields[field]}</dt>
                        <dd>
                          {person?.[field] ? (
                            LTR_FIELDS.has(field) ? <bdi dir="ltr">{person[field]}</bdi> : person[field]
                          ) : <span className={styles.muted}>{t.notSet}</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <StatusLine status={profile.status} t={t} />
                </>
              )}
            </section>

            <section className={styles.section} aria-labelledby="account-b-password">
              <div className={styles.sectionHead}>
                <div className={styles.passwordHead}>
                  <KeyRound size={18} aria-hidden="true" className={styles.headIcon} />
                  <div>
                    <h2 id="account-b-password" className={styles.sectionTitle}>{t.password}</h2>
                    <p className={styles.muted}>{t.passwordSummary}</p>
                  </div>
                </div>
                <Button
                  variant={passwordOpen ? 'ghost' : 'outline'}
                  size="sm"
                  className={passwordOpen ? undefined : styles.outlineButton}
                  onClick={togglePassword}
                  aria-expanded={passwordOpen}
                  aria-controls="account-b-password-form"
                >
                  {passwordOpen ? t.cancel : t.change}
                </Button>
              </div>
              {passwordOpen ? (
                <form id="account-b-password-form" onSubmit={savePassword} noValidate className={styles.passwordForm}>
                  <div className={styles.formGrid}>
                    {['current_password', 'password', 'password_confirmation'].map((field) => (
                      <div key={field} className={field === 'current_password' ? styles.fullRow : undefined}>
                        <InputField
                          label={t.fields[field]}
                          name={field}
                          type="password"
                          autoComplete={field === 'current_password' ? 'current-password' : 'new-password'}
                          value={password.form[field]}
                          onChange={(event) => password.setField(field, event.target.value)}
                          error={password.errors[field] ? t.fieldErrors[password.errors[field]] : undefined}
                          hint={field === 'password' ? t.passwordHint : undefined}
                          disabled={password.saving}
                          required
                        />
                      </div>
                    ))}
                  </div>
                  <StatusLine status={password.status} t={t} />
                  <div className={styles.actions}>
                    <Button type="submit" variant="primary" loading={password.saving}>{t.changePassword}</Button>
                  </div>
                </form>
              ) : null}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
