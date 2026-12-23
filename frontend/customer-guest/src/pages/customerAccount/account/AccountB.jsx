// «حسابي», variant B (#250 prototype): profile with a side column. The identity and
// the account shortcuts sit in a start-side column; the main column holds the recent
// orders, the personal details (read first, edited in place) and the password.
import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Heart, KeyRound, LogOut, Mail, MapPin, Package, Pencil, Phone, Star,
} from 'lucide-react';
import { Badge } from '../../../components/Badge.jsx';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { Skeleton } from '../../../components/Skeleton.jsx';
import { useApi } from '../../../context/apiContext.js';
import { formatDate, formatMoney, formatNumber, orderStatus, useAccountLanguage } from '../format.js';
import { ACCOUNT_COPY, PROFILE_AUTOCOMPLETE, PROFILE_FIELDS } from './accountCopy.js';
import { FirstPassword } from './FirstPassword.jsx';
import { ProfilePhoto } from './ProfilePhoto.jsx';
import {
  initialsOf, useAccountCounts, useLatestOrders, usePasswordChange, useProfile, useProfilePhoto,
} from './useAccountData.js';
import '../accountSurface.css';
import styles from './AccountB.module.css';

const SHORTCUTS = [
  { key: 'orders', page: 'my-orders', icon: Package },
  { key: 'wishlist', page: 'wishlist', icon: Heart },
  { key: 'reviews', page: 'my-reviews', icon: Star },
  { key: 'addresses', page: 'addresses', icon: MapPin },
];
const LTR_FIELDS = new Set(['email', 'phone']);

function StatusLine({ status, t }) {
  if (!status) return null;
  return (
    <p className={status.type === 'error' ? styles.statusError : styles.statusSuccess} role={status.type === 'error' ? 'alert' : 'status'}>
      {t.status[status.code]}
    </p>
  );
}

/** Under the email field: what a change does, or the email that already waits (#385). */
function EmailHint({ waiting, copy }) {
  return waiting ? <>{copy.hintWaiting} <bdi dir="ltr" className={styles.hintEmail}>{waiting}</bdi></> : copy.hint;
}

/** The new email until its link is opened (#385, ADR 0055), as one more personal detail. */
function WaitingEmail({ email, copy, busy, onResend, onCancel }) {
  const resendButton = useRef(null);
  const cancelButton = useRef(null);
  // The pressed button is disabled while the request runs, and a disabled button loses the focus.
  useEffect(() => {
    if (!busy) return undefined;
    const pressed = (busy === 'resend' ? resendButton : cancelButton).current;
    return () => { if (document.activeElement === document.body) pressed.focus(); };
  }, [busy]);

  return (
    <div className={`${styles.detail} ${styles.fullRow}`}>
      <dt>{copy.label}</dt>
      <dd className={styles.waitingEmail}>
        <bdi dir="ltr">{email}</bdi>
        <Badge text={copy.waiting} variant="warning" />
      </dd>
      <dd className={styles.muted}>{copy.help}</dd>
      <dd className={styles.waitingActions}>
        <Button variant="outline" size="sm" className={styles.outlineButton} loading={busy === 'resend'} disabled={Boolean(busy)} onClick={onResend} ref={resendButton}>
          {copy.resend}
        </Button>
        <Button variant="ghost" size="sm" loading={busy === 'cancel'} disabled={Boolean(busy)} onClick={onCancel} ref={cancelButton}>{copy.cancel}</Button>
      </dd>
    </div>
  );
}

export default function AccountB({ onNavigate, onLogout }) {
  const { lang, english, theme, dir } = useAccountLanguage();
  const t = ACCOUNT_COPY[lang];
  const { session } = useApi();
  const { counts, settled } = useAccountCounts();
  const orders = useLatestOrders();
  const profile = useProfile(t.emailChange);
  const password = usePasswordChange();
  const [editing, setEditing] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const editButton = useRef(null);
  const photo = useProfilePhoto({ limits: profile.photoLimits, copy: t.photo });

  const countsLoading = !settled;
  const profileLoad = profile.load;
  const person = profileLoad === 'ready' ? profile.profile : null;
  const fullName = [person?.first_name, person?.last_name].filter(Boolean).join(' ');
  const Forward = english ? ChevronRight : ChevronLeft;
  const initials = person ? initialsOf(person) : '';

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
  const answerWaitingEmail = async (action) => {
    // The button that had the focus is gone with the waiting email.
    if (await action()) editButton.current?.focus();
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
              <ProfilePhoto
                url={session.user?.profile_photo_url ?? null}
                initials={initials}
                t={t}
                busy={photo.busy}
                disabled={!person || !photo.ready}
                accept={photo.accept}
                onPick={photo.upload}
                onRemove={photo.remove}
              />
              {profileLoad === 'loading' ? (
                <div className={styles.personSkeleton} aria-label={t.loading}>
                  <Skeleton width="70%" height={18} />
                  <Skeleton width="90%" />
                </div>
              ) : (
                <>
                  <p className={styles.name}><bdi>{fullName || t.greeting('')}</bdi></p>
                  {person?.email || person?.phone ? (
                    <div className={styles.contacts}>
                      {person.email ? (
                        <p className={styles.contact}>
                          <Mail size={15} aria-hidden="true" />
                          <bdi dir="ltr">{person.email}</bdi>
                        </p>
                      ) : null}
                      {person.phone ? (
                        <p className={styles.contact}>
                          <Phone size={15} aria-hidden="true" />
                          <bdi dir="ltr" className="tabular">{person.phone}</bdi>
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </>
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
                <div role="alert">
                  <p className={styles.statusError}>{t.ordersError}</p>
                  <Button variant="outline" size="sm" className={styles.outlineButton} onClick={orders.retry}>{t.retry}</Button>
                </div>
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
                        <bdi dir="ltr" className={`${styles.orderNumber} tabular`}>{order.order_number ?? `#${order.id}`}</bdi>
                        <span className={styles.orderMeta}>
                          {formatDate(order.date, lang)}
                          {order.items_count ? <span className={styles.dot}>{t.items(order.items_count)}</span> : null}
                        </span>
                        <span className={`${styles.orderTotal} tabular`}><bdi dir="ltr">{formatMoney(order.total_price, lang)}</bdi></span>
                        <span className={styles.orderStatus}><Badge text={status[lang]} variant={status.tone} /></span>
                        <button
                          type="button"
                          className={styles.track}
                          onClick={() => onNavigate?.('my-orders', { orderId: order.id })}
                          aria-label={`${t.viewOrder} ${order.order_number ?? order.id}`}
                        >
                          {t.viewOrder}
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
                  <Button variant="outline" size="sm" className={styles.outlineButton} icon={<Pencil size={14} />} onClick={startEdit} ref={editButton}>
                    {t.edit}
                  </Button>
                ) : null}
              </div>

              {profileLoad === 'error' ? (
                <div role="alert">
                  <p className={styles.statusError}>{t.profileLoadError}</p>
                  <Button variant="outline" size="sm" className={styles.outlineButton} onClick={profile.retry}>{t.retry}</Button>
                </div>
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
                          dir={LTR_FIELDS.has(field) ? 'ltr' : 'auto'}
                          value={profile.form[field]}
                          onChange={(event) => profile.setField(field, event.target.value)}
                          error={profile.errors[field] ? t.fieldErrors[profile.errors[field]] : undefined}
                          hint={field === 'email' ? <EmailHint waiting={person?.pending_email} copy={t.emailChange} /> : undefined}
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
                      <Fragment key={field}>
                        <div className={styles.detail}>
                          <dt>{t.fields[field]}</dt>
                          <dd>
                            {person?.[field] ? (
                              LTR_FIELDS.has(field) ? <bdi dir="ltr">{person[field]}</bdi> : <bdi>{person[field]}</bdi>
                            ) : <span className={styles.muted}>{t.notSet}</span>}
                          </dd>
                        </div>
                        {/* After the phone, which shares a row with the email. */}
                        {field === 'phone' && person?.pending_email ? (
                          <WaitingEmail
                            email={person.pending_email}
                            copy={t.emailChange}
                            busy={profile.emailBusy}
                            onResend={() => answerWaitingEmail(profile.resendEmailLink)}
                            onCancel={() => answerWaitingEmail(profile.cancelEmailChange)}
                          />
                        ) : null}
                      </Fragment>
                    ))}
                  </dl>
                  <StatusLine status={profile.status} t={t} />
                </>
              )}
            </section>

            {session.user?.has_password === false ? <FirstPassword title={t.password} lang={lang} /> : (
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
