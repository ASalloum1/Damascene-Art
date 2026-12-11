// «حسابي», variant C (#250 prototype): tabs. A header band carries the greeting and the
// account counts as one row of links; below it, three tabs: an overview led by the
// latest order and its progress, the personal details form, and security.
import { useId, useRef, useState } from 'react';
import {
  Check, ChevronLeft, ChevronRight, Heart, LogOut, MapPin, Package, Star, Truck,
} from 'lucide-react';
import { Badge } from '../../../components/Badge.jsx';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { ORDER_STATUS, formatDate, formatMoney, orderStatus, useAccountLanguage } from '../format.js';
import { ACCOUNT_COPY, PROFILE_AUTOCOMPLETE, PROFILE_FIELDS } from './accountCopy.js';
import {
  EMPTY_COUNTS, useAccountCounts, useLatestOrders, usePasswordChange, useProfile,
} from './useAccountData.js';
import '../accountSurface.css';
import styles from './AccountC.module.css';

const TABS = ['overview', 'profile', 'security'];
const COUNT_LINKS = [
  { key: 'orders', page: 'my-orders', icon: Package },
  { key: 'wishlist', page: 'wishlist', icon: Heart },
  { key: 'reviews', page: 'my-reviews', icon: Star },
  { key: 'addresses', page: 'addresses', icon: MapPin },
];
const ZERO_COUNTS = { orders: 0, wishlist: 0, reviews: 0, addresses: 0 };
const PROGRESS = ['new', 'processing', 'shipped', 'completed'];
const LTR_FIELDS = new Set(['email', 'phone']);

function StatusLine({ status, t }) {
  if (!status) return null;
  return (
    <p className={status.type === 'error' ? styles.statusError : styles.statusSuccess} role={status.type === 'error' ? 'alert' : 'status'}>
      {t.status[status.code]}
    </p>
  );
}

function OrderProgress({ status, lang }) {
  const current = orderStatus(status);
  return (
    <ol className={styles.progress}>
      {PROGRESS.map((key, index) => {
        const done = index <= current.step;
        return (
          <li key={key} className={done ? styles.stepDone : styles.step} aria-current={index === current.step ? 'step' : undefined}>
            <span className={styles.stepMark} aria-hidden="true">{done ? <Check size={14} strokeWidth={3} /> : null}</span>
            <span className={styles.stepLabel}>{ORDER_STATUS[key][lang]}</span>
          </li>
        );
      })}
    </ol>
  );
}

function OverviewTab({ orders, lang, t, onNavigate }) {
  const Forward = lang === 'en' ? ChevronRight : ChevronLeft;
  if (orders.state === 'loading') {
    return (
      <div className={styles.feature} role="status" aria-label={t.ordersLoading}>
        <Skeleton width="40%" height={22} />
        <Skeleton variant="row" count={2} />
        <Skeleton height={48} />
      </div>
    );
  }
  if (orders.state === 'error') return <p className={styles.statusError} role="alert">{t.ordersError}</p>;
  if (orders.items.length === 0) {
    return (
      <div className={styles.empty}>
        <Package size={40} strokeWidth={1.2} aria-hidden="true" className={styles.emptyIcon} />
        <p className={styles.emptyTitle}>{t.ordersEmpty}</p>
        <p className={styles.muted}>{t.ordersEmptyHint}</p>
        <Button variant="outline" className={styles.outlineButton} onClick={() => onNavigate?.('shop')}>{t.browseShop}</Button>
      </div>
    );
  }

  // The order still on its way leads; with none, the most recent one.
  const active = orders.items.find((order) => orderStatus(order.status).step >= 0 && orderStatus(order.status).step < 3);
  const latest = active ?? orders.items[0];
  const earlier = orders.items.filter((order) => order !== latest);
  const status = orderStatus(latest.status);
  const ended = status.step < 0;
  return (
    <>
      <section className={styles.feature} aria-labelledby="account-c-latest">
        <div className={styles.featureHead}>
          <div>
            <h2 id="account-c-latest" className={styles.featureLabel}>{active ? t.activeOrder : t.latestOrder}</h2>
            <p className={`${styles.featureNumber} tabular`}><bdi>{latest.order_number ?? `#${latest.id}`}</bdi></p>
            <p className={styles.muted}>
              {formatDate(latest.created_at, lang)}
              {latest.items_count ? ` · ${t.items(latest.items_count)}` : ''}
            </p>
          </div>
          <div className={styles.featureTotal}>
            <span className={styles.muted}>{t.orderTotal}</span>
            <strong className="tabular">{formatMoney(latest.total_price, lang)}</strong>
          </div>
        </div>
        {ended ? (
          <p className={styles.ended}>
            <Badge text={status[lang]} variant={status.tone} />
            <span>{t.endedOrder}</span>
          </p>
        ) : (
          <OrderProgress status={latest.status} lang={lang} />
        )}
        <div className={styles.featureActions}>
          <Button variant="primary" icon={<Truck size={16} />} onClick={() => onNavigate?.('tracking', { orderId: latest.id })}>
            {t.trackOrder}
          </Button>
        </div>
      </section>

      {earlier.length > 0 ? (
        <section className={styles.earlier} aria-labelledby="account-c-earlier">
          <h2 id="account-c-earlier" className={styles.earlierTitle}>{t.otherOrders}</h2>
          <ul className={styles.earlierList}>
            {earlier.map((order) => {
              const rowStatus = orderStatus(order.status);
              return (
                <li key={order.id} className={styles.earlierRow}>
                  <bdi className={`${styles.earlierNumber} tabular`}>{order.order_number ?? `#${order.id}`}</bdi>
                  <span className={styles.muted}>{formatDate(order.created_at, lang)}</span>
                  <span className={`${styles.earlierTotal} tabular`}>{formatMoney(order.total_price, lang)}</span>
                  <Badge text={rowStatus[lang]} variant={rowStatus.tone} />
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => onNavigate?.('tracking', { orderId: order.id })}
                    aria-label={`${t.trackOrder} ${order.order_number ?? order.id}`}
                    title={t.trackOrder}
                  >
                    <Truck size={17} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <button type="button" className={styles.textLink} onClick={() => onNavigate?.('my-orders')}>
        {t.allOrders}
        <Forward size={16} aria-hidden="true" />
      </button>
    </>
  );
}

export default function AccountC({ onNavigate, onLogout }) {
  const { lang, english, theme, dir } = useAccountLanguage();
  const t = ACCOUNT_COPY[lang];
  const forced = usePrototypeState();
  const live = useAccountCounts();
  const liveOrders = useLatestOrders();
  const profile = useProfile();
  const password = usePasswordChange();
  const [tab, setTab] = useState('overview');
  const tabRefs = useRef({});
  const baseId = useId();

  const counts = forced === 'empty' ? ZERO_COUNTS : forced ? EMPTY_COUNTS : live.counts;
  const countsLoading = forced === 'loading' || (!forced && !live.settled);
  const orders = forced === 'loading' ? { state: 'loading', items: [] }
    : forced === 'error' ? { state: 'error', items: [] }
      : forced === 'empty' ? { state: 'ready', items: [] } : liveOrders;
  const profileLoad = forced === 'loading' ? 'loading' : forced === 'error' ? 'error' : profile.load;
  const firstName = profileLoad === 'ready' ? profile.profile?.first_name : '';
  const selectTab = (next) => {
    setTab(next);
    tabRefs.current[next]?.focus();
  };
  const onTabKey = (event) => {
    const index = TABS.indexOf(tab);
    // Arrow keys follow reading direction; they stay inside the tab list.
    const forward = english ? 'ArrowRight' : 'ArrowLeft';
    const back = english ? 'ArrowLeft' : 'ArrowRight';
    let next = null;
    if (event.key === forward) next = TABS[(index + 1) % TABS.length];
    else if (event.key === back) next = TABS[(index - 1 + TABS.length) % TABS.length];
    else if (event.key === 'Home') next = TABS[0];
    else if (event.key === 'End') next = TABS[TABS.length - 1];
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    selectTab(next);
  };

  const saveProfile = (event) => {
    event.preventDefault();
    profile.submit();
  };
  const savePassword = (event) => {
    event.preventDefault();
    password.submit();
  };

  return (
    <div className={`account-surface ${styles.surface}`} lang={lang} dir={dir} data-auth-theme={theme}>
      <header className={styles.band}>
        <div className={styles.inner}>
          <h1 className={styles.greeting}>
            {profileLoad === 'loading' ? <Skeleton width={220} height={34} /> : t.greeting(firstName)}
          </h1>
          <nav aria-label={t.shortcutsLabel}>
            <ul className={styles.counts}>
              {COUNT_LINKS.map(({ key, page, icon }) => {
                const Icon = icon;
                const count = counts[key];
                return (
                  <li key={key}>
                    <button type="button" className={styles.countLink} onClick={() => onNavigate?.(page)}>
                      <Icon size={16} aria-hidden="true" />
                      {countsLoading && count === null ? (
                        <><Skeleton width={56} height={14} /><span className="visually-hidden">{t.shortcuts[key]}</span></>
                      ) : count === null ? (
                        <span>{t.shortcuts[key]}</span>
                      ) : (
                        <span className="tabular">{t.countsLine[key](count)}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </header>

      <div className={styles.inner}>
        <div role="tablist" aria-label={t.title} className={styles.tabs} onKeyDown={onTabKey}>
          {TABS.map((key) => (
            <button
              key={key}
              ref={(node) => { tabRefs.current[key] = node; }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={`${baseId}-panel-${key}`}
              tabIndex={tab === key ? 0 : -1}
              className={tab === key ? styles.tabActive : styles.tab}
              onClick={() => setTab(key)}
            >
              {t.tabs[key]}
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          id={`${baseId}-panel-${tab}`}
          aria-labelledby={`${baseId}-tab-${tab}`}
          className={styles.panel}
        >
          {tab === 'overview' ? (
            <OverviewTab orders={orders} lang={lang} t={t} onNavigate={onNavigate} />
          ) : tab === 'profile' ? (
            <section aria-labelledby={`${baseId}-profile-title`} className={styles.formSection}>
              <h2 id={`${baseId}-profile-title`} className={styles.sectionTitle}>{t.profile}</h2>
              {profileLoad === 'error' ? (
                <p className={styles.statusError} role="alert">{t.profileLoadError}</p>
              ) : null}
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
                        disabled={profileLoad !== 'ready' || profile.saving}
                        required={['first_name', 'last_name', 'email'].includes(field)}
                      />
                    </div>
                  ))}
                </div>
                <StatusLine status={profile.status} t={t} />
                <div className={styles.actions}>
                  <Button type="submit" variant="primary" loading={profile.saving} disabled={profileLoad !== 'ready'}>
                    {t.save}
                  </Button>
                </div>
              </form>
            </section>
          ) : (
            <>
              <section aria-labelledby={`${baseId}-password-title`} className={styles.formSection}>
                <h2 id={`${baseId}-password-title`} className={styles.sectionTitle}>{t.changePassword}</h2>
                <p className={styles.muted}>{t.passwordSummary}</p>
                <form onSubmit={savePassword} noValidate className={styles.passwordForm}>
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
              </section>
              <section className={styles.signOutRow} aria-labelledby={`${baseId}-signout-title`}>
                <div>
                  <h2 id={`${baseId}-signout-title`} className={styles.sectionTitle}>{t.signOut}</h2>
                  <p className={styles.muted}>{t.signOutSummary}</p>
                </div>
                <Button variant="outline" className={styles.outlineButton} icon={<LogOut size={16} />} onClick={onLogout}>
                  {t.signOut}
                </Button>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
