// Staff profile header for the branch and the online manager: the identity,
// then a strip of labelled facts (#96, approved prototype variant B).
import { CalendarDays, Globe, ShieldCheck, Store } from 'lucide-react';
import { profileDisplayName } from '../../../shared/staffProfile.mjs';
import { storeDisplayName } from '../../../shared/storeDisplayName.mjs';
import styles from './ProfileHeader.module.css';
import PageHead from '../../../shared/staffShell/PageHead.jsx';

export default function ProfileHeader({ profile, role, english, copy, initials, joined }) {
  const online = role === 'online-manager';
  const StoreIcon = online ? Globe : Store;
  return (
    <section className={styles.strip} aria-labelledby="profile-name">
      <PageHead />
      <div className={styles.stripIdentity}>
        <div className={styles.stripAvatar} aria-hidden="true">{initials}</div>
        <div className={styles.stripNames}>
          <h2 id="profile-name" className={styles.stripName}><bdi>{profileDisplayName(profile)}</bdi></h2>
          <p className={styles.stripEmail}><bdi dir="ltr">{profile?.email}</bdi></p>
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
            <dd><bdi>{storeDisplayName({ name: profile.store.name, kind: online ? 'online' : 'branch' }, english)}</bdi></dd>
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
