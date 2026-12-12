// PROTOTYPE ONLY (#245, round 4): the bar on the admin's requests page while the owner
// tries the round. It opens a request in each state (the newest request the stack holds in
// that state, so it works on any seeded stack) and switches language and theme. No design
// variants: round 4 is one design. It sits in the page's flow above the requests, folded to a
// small pill until clicked, so it never covers a card or a button (round-4 test, 13 Dec 2026).
// Renders nothing outside development builds, nor in an automated browser (tests and
// captures). The port to the integration branch drops this file.

import { useEffect, useState } from 'react';
import { ChevronDown, FlaskConical, Languages, Moon, Sun } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { STATUSES, EXECUTION_STATUSES, statusLabel } from '../specialRequests/requestsModel.js';
import styles from './PrototypeVariantBar.module.css';

const ORDER = [...STATUSES, ...EXECUTION_STATUSES, 'rejected', 'closed', 'cancelled'];

/**
 * @param list `({ signal }) → { requests }`, the admin list
 * @param onOpen `(id)` opens a request on its page
 */
export default function Round4StaffBar({ list, onOpen }) {
  const { preferences, setPreference } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [byStatus, setByStatus] = useState([]);
  const [open, setOpen] = useState(false);
  const shown = import.meta.env.DEV && typeof navigator !== 'undefined' && !navigator.webdriver;

  useEffect(() => {
    if (!shown) return undefined;
    const controller = new AbortController();
    list({ signal: controller.signal })
      .then((data) => {
        const newest = new Map();
        for (const request of data?.requests ?? []) {
          const status = request.status ?? 'new';
          if (!newest.has(status) || request.id > newest.get(status).id) newest.set(status, request);
        }
        setByStatus(ORDER.filter((status) => newest.has(status)).map((status) => ({ status, id: newest.get(status).id })));
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') console.error('Round4StaffBar.load: failed to list requests', { status: error?.status });
      });
    return () => controller.abort();
  }, [list, shown]);

  if (!shown) return null;
  const dark = preferences.theme === 'dark'
    || (preferences.theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  return (
    <div className={styles.dock} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <div className={styles.panel} role="toolbar" aria-label={english ? 'Prototype' : 'نموذج أولي'}>
        <button type="button" className={styles.tag} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <FlaskConical size={14} aria-hidden="true" />
          <span>{english ? 'Prototype, round 4' : 'نموذج أولي، الجولة 4'}</span>
          <ChevronDown size={14} aria-hidden="true" className={styles.chevron} />
        </button>
        {open ? (
          <>
            <label className={styles.stateField}>
              <span className={styles.srOnly}>{english ? 'Open a request in a state' : 'افتح طلباً في حالة'}</span>
              <select value="" onChange={(event) => { if (event.target.value) onOpen(Number(event.target.value)); }}>
                <option value="">{english ? 'Open a request in a state…' : 'افتح طلباً في حالة…'}</option>
                {byStatus.map(({ status, id }) => (
                  <option key={status} value={id}>{`${statusLabel(status, english)} · #${id}`}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={styles.toggle}
              onClick={() => setPreference('language', english ? 'ar' : 'en')}
              aria-label={english ? 'Switch to Arabic' : 'التبديل إلى الإنكليزية'}
              title={english ? 'Switch to Arabic' : 'التبديل إلى الإنكليزية'}
            >
              <Languages size={15} aria-hidden="true" />
              <span>{english ? 'عربي' : 'EN'}</span>
            </button>
            <button
              type="button"
              className={styles.toggle}
              onClick={() => setPreference('theme', dark ? 'light' : 'dark')}
              aria-label={dark ? (english ? 'Light theme' : 'المظهر الفاتح') : (english ? 'Dark theme' : 'المظهر الداكن')}
              title={dark ? (english ? 'Light theme' : 'المظهر الفاتح') : (english ? 'Dark theme' : 'المظهر الداكن')}
            >
              {dark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
