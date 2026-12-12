// PROTOTYPE ONLY (#244), round 2. The block `/orders?variant=C` adds to «طلباتي»: the
// custom orders and wholesale requests sent from the prototype form in this browser tab
// (sessionStorage), each «بانتظار الموافقة». Stands in for the server's list until the
// requests have a table. Loaded lazily by MyOrdersPage.jsx in a dev build only.
//
// Round 3 (owner, 12 Dec 2026): fixed examples of each state after the decision follow
// the sent requests, shaped like #261's `GET customers/special-orders` rows. Only three
// lines are new: a rejected request shows the admin's reason when there is one (69); a
// closed one shows «مغلق» with a line and «تواصل معنا» (28, approved wording); an accepted
// one being prepared or shipped shows «لإلغاء الطلب، تواصل معنا» (68: only the admin
// cancels, so the customer asks through messages). The agreed price is decision 9.2.

import { useState } from 'react';
import { Building2, FlaskConical, Gem } from 'lucide-react';
import { Badge } from '../../components/Badge.jsx';
import buttonStyles from '../../components/Button.module.css';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { appHref, goToPrototypeHref } from '../../../../shared/specialRequestsPrototype/prototypeUrl.js';
import { requestCopyFor } from './requestCopy.js';
import { readSentRequests } from './requestLines.js';
import { WholesalePrototypeBar } from './WholesalePrototypeBar.jsx';
import styles from './SentRequestsPrototype.module.css';

const FORM_HREF = appHref(import.meta.env.BASE_URL, 'custom-order', { variant: 'C' });
const CONTACT_HREF = appHref(import.meta.env.BASE_URL, 'contact');

// Fixed examples after the decision (#261 shape: id, type, customer_status, agreed_price,
// and the rejection reason the owner wants the customer to see, 69).
const EXAMPLES = [
  { type: 'custom', number: 38, status: 'processing', sentAt: '2026-12-03T17:25:00+03:00', lines: 1, agreedPrice: 260 },
  { type: 'wholesale', number: 7, status: 'shipped', sentAt: '2026-11-02T10:10:00+03:00', lines: 1, agreedPrice: 17500, organization: 'مديرية الثقافة' },
  { type: 'custom', number: 33, status: 'completed', sentAt: '2026-11-15T10:20:00+03:00', lines: 1, agreedPrice: 280 },
  { type: 'custom', number: 35, status: 'rejected', sentAt: '2026-10-28T13:40:00+03:00', lines: 1, reason: 'لا نصنع الزجاج المنفوخ بهذا الحجم حالياً.' },
  { type: 'wholesale', number: 6, status: 'rejected', sentAt: '2026-12-06T13:45:00+03:00', lines: 1, organization: 'مقهى شمس' },
  { type: 'custom', number: 36, status: 'closed', sentAt: '2026-12-05T10:15:00+03:00', lines: 1 },
  { type: 'custom', number: 34, status: 'cancelled', sentAt: '2026-11-22T16:30:00+03:00', lines: 1, agreedPrice: 380 },
];

const BADGE = {
  pending: 'warning',
  processing: 'neutral',
  shipped: 'neutral',
  completed: 'success',
  rejected: 'error',
  closed: 'neutral',
  cancelled: 'error',
};

const CANCEL_BY_MESSAGE = new Set(['processing', 'shipped']);
const formatPrice = (amount) => Number(amount).toLocaleString('en-US');

const dateFormat = (english) => new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

export default function SentRequestsPrototype() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = requestCopyFor(english);
  const [sent] = useState(readSentRequests);
  const requests = [...sent.map((request) => ({ ...request, status: 'pending', lines: request.lines?.length ?? 0 })), ...EXAMPLES];
  const format = dateFormat(english);
  const contactLink = (label) => (
    <a
      href={CONTACT_HREF}
      className={styles.contactLink}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        goToPrototypeHref(CONTACT_HREF);
      }}
    >
      {label}
    </a>
  );

  return (
    <section className={styles.block} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'} aria-labelledby="sent-requests-title">
      <div className={styles.head}>
        <h3 id="sent-requests-title" className={styles.title}>{t.ordersBlockTitle}</h3>
        <span className={styles.tag}>
          <FlaskConical size={14} aria-hidden="true" />
          {t.ordersBlockTag}
        </span>
      </div>
      <p className={styles.hint}>{`${t.ordersBlockHint} ${t.ordersExamplesHint}`}</p>
      {sent.length === 0 ? (
        <div className={styles.empty}>
          <p>{t.ordersBlockEmpty}</p>
          <a
            href={FORM_HREF}
            className={`${buttonStyles.btn} ${buttonStyles.outline} ${buttonStyles.sm} ${styles.action}`}
            onClick={(event) => {
              event.preventDefault();
              goToPrototypeHref(FORM_HREF);
            }}
          >
            <span className={buttonStyles.label}>{t.ordersBlockAction}</span>
          </a>
        </div>
      ) : null}
      {requests.length ? (
        <ul className={styles.list}>
          {requests.map((request) => {
            const wholesale = request.type === 'wholesale';
            const Icon = wholesale ? Building2 : Gem;
            const typeName = wholesale ? t.wholesaleType : t.customType;
            return (
              <li key={`${request.type}-${request.number}-${request.status}`} className={styles.item}>
                <span className={styles.icon} aria-hidden="true"><Icon size={20} /></span>
                <div className={styles.main}>
                  <div className={styles.itemHead}>
                    <span className={styles.number}>{`${typeName} #${request.number}`}</span>
                    <Badge text={t.statusLabels[request.status]} variant={BADGE[request.status]} />
                  </div>
                  <p className={styles.meta}>
                    <span>{`${t.ordersSentOn} `}<time dateTime={request.sentAt}>{format.format(new Date(request.sentAt))}</time></span>
                    <span aria-hidden="true">·</span>
                    <span>{t.ordersProducts(request.lines)}</span>
                    {request.agreedPrice ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{t.ordersAgreedPrice(formatPrice(request.agreedPrice))}</span>
                      </>
                    ) : null}
                    {request.organization ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{request.organization}</span>
                      </>
                    ) : null}
                  </p>
                  {request.status === 'rejected' && request.reason ? (
                    <p className={styles.note} data-tone="error">
                      <strong>{t.ordersRejectedReason}</strong>
                      {' '}
                      <bdi>{request.reason}</bdi>
                    </p>
                  ) : null}
                  {request.status === 'closed' ? (
                    <p className={styles.note}>
                      {t.ordersClosedLine}
                      {' '}
                      {contactLink(t.ordersClosedContact)}
                    </p>
                  ) : null}
                  {CANCEL_BY_MESSAGE.has(request.status) ? (
                    <p className={styles.note}>
                      {t.ordersCancelLine}
                      {' '}
                      {contactLink(t.ordersContactUs)}
                      {t.ordersCancelEnd}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      <WholesalePrototypeBar variant="C2" english={english} />
    </section>
  );
}
