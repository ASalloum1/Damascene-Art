// PROTOTYPE (#96): header variants B and C of the staff profile page, shown
// next to variant A (the header already in ProfilePage.jsx) through ?variant=.
// The two cards below the header are outside this prototype.
import { CalendarDays, Globe, ShieldCheck, Store } from 'lucide-react';
import { profileDisplayName } from '../../../shared/staffProfile.mjs';
import styles from './ProfileHeaderVariants.module.css';

/** B: the identity on top and a labelled facts strip under it. */
export function ProfileHeaderFactsStrip({ profile, role, copy, initials, joined }) {
  const StoreIcon = role === 'online-manager' ? Globe : Store;
  return (
    <section className={styles.strip} aria-labelledby="profile-name">
      <div className={styles.stripIdentity}>
        <div className={styles.stripAvatar} aria-hidden="true">{initials}</div>
        <div className={styles.stripNames}>
          <h2 id="profile-name" className={styles.stripName}>{profileDisplayName(profile)}</h2>
          <p className={styles.stripEmail} dir="ltr">{profile?.email}</p>
        </div>
      </div>
      <dl className={styles.stripFacts}>
        <div className={styles.stripFact}>
          <dt><ShieldCheck size={15} aria-hidden="true" />{copy.role}</dt>
          <dd className={styles.stripRole}>{copy.roles[role]}</dd>
        </div>
        {profile?.store?.name ? (
          <div className={styles.stripFact}>
            <dt><StoreIcon size={15} aria-hidden="true" />{copy.store}</dt>
            <dd>{profile.store.name}</dd>
          </div>
        ) : null}
        {joined ? (
          <div className={styles.stripFact}>
            <dt><CalendarDays size={15} aria-hidden="true" />{copy.joined}</dt>
            <dd>{joined}</dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}

/** C: no card; the name leads the page like a page title, facts sit at the end side. */
export function ProfileHeaderMasthead({ profile, role, copy, initials, joined }) {
  return (
    <header className={styles.masthead}>
      <div className={styles.mastLead}>
        <div className={styles.mastAvatar} aria-hidden="true">{initials}</div>
        <div className={styles.mastNames}>
          <div className={styles.mastTitleRow}>
            <h2 className={styles.mastName}>{profileDisplayName(profile)}</h2>
            <span className={styles.mastRole}>
              <span className="visually-hidden">{copy.role}: </span>
              <span>{copy.roles[role]}</span>
            </span>
          </div>
          <p className={styles.mastEmail} dir="ltr">{profile?.email}</p>
        </div>
      </div>
      <dl className={styles.mastFacts}>
        {profile?.store?.name ? (
          <div className={styles.mastFact}>
            <dt>{copy.store}</dt>
            <dd>{profile.store.name}</dd>
          </div>
        ) : null}
        {joined ? (
          <div className={styles.mastFact}>
            <dt>{copy.joined}</dt>
            <dd>{joined}</dd>
          </div>
        ) : null}
      </dl>
    </header>
  );
}
