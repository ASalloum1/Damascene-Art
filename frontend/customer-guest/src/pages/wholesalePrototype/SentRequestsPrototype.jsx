// PROTOTYPE ONLY (#244), round 2. The block `/orders?variant=C` adds to «طلباتي»: the
// custom orders and wholesale requests sent from the prototype form in this browser tab
// (sessionStorage), each «بانتظار الموافقة». Stands in for the server's list until the
// requests have a table. Loaded lazily by MyOrdersPage.jsx in a dev build only.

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

const dateFormat = (english) => new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

export default function SentRequestsPrototype() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = requestCopyFor(english);
  const [requests] = useState(readSentRequests);
  const format = dateFormat(english);

  return (
    <section className={styles.block} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'} aria-labelledby="sent-requests-title">
      <div className={styles.head}>
        <h3 id="sent-requests-title" className={styles.title}>{t.ordersBlockTitle}</h3>
        <span className={styles.tag}>
          <FlaskConical size={14} aria-hidden="true" />
          {t.ordersBlockTag}
        </span>
      </div>
      <p className={styles.hint}>{t.ordersBlockHint}</p>
      {requests.length ? (
        <ul className={styles.list}>
          {requests.map((request) => {
            const wholesale = request.type === 'wholesale';
            const Icon = wholesale ? Building2 : Gem;
            const typeName = wholesale ? t.wholesaleType : t.customType;
            return (
              <li key={`${request.type}-${request.number}`} className={styles.item}>
                <span className={styles.icon} aria-hidden="true"><Icon size={20} /></span>
                <div className={styles.main}>
                  <div className={styles.itemHead}>
                    <span className={styles.number}>{`${typeName} #${request.number}`}</span>
                    <Badge text={t.statusPending} variant="warning" />
                  </div>
                  <p className={styles.meta}>
                    <span>{`${t.ordersSentOn} `}<time dateTime={request.sentAt}>{format.format(new Date(request.sentAt))}</time></span>
                    <span aria-hidden="true">·</span>
                    <span>{t.ordersProducts(request.lines?.length ?? 0)}</span>
                    {request.organization ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{request.organization}</span>
                      </>
                    ) : null}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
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
      )}
      <WholesalePrototypeBar variant="C2" english={english} />
    </section>
  );
}
