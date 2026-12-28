// «الملف الشخصي» of the three staff roles (#404): who I am here, my password, and where my account is open.
// Before, each app had a page of its own with the same logic (#91); the band of facts is #96's variant B.
import { useEffect, useRef, useState } from 'react';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import { useAuthPreferences } from '../authPreferencesContext.js';
import LoadFailure from '../LoadFailure.jsx';
import { profileDisplayName, profileJoinedMonth, staffProfileCopy } from '../staffProfile.mjs';
import PageHead from '../staffShell/PageHead.jsx';
import { storeDisplayName } from '../storeDisplayName.mjs';
import Devices from './Devices.jsx';
import PasswordForm from './PasswordForm.jsx';
import PersonalForm from './PersonalForm.jsx';
import ProfilePhoto from './ProfilePhoto.jsx';
import { readProfile } from './profileApi.js';
import s from './ProfilePage.module.css';

/**
 * @param {'admin'|'store-manager'|'online-manager'} role
 * @param {(profile: object) => void} onProfile — the saved profile, for the account button
 * @param {({ message, type }) => void} notify
 * @param {(url: string|null) => string|null} imageUrl
 */
export default function ProfilePage({ role, onProfile, notify, imageUrl }) {
  const english = useAuthPreferences().preferences.language === 'en';
  const copy = staffProfileCopy(english);
  const [found, setFound] = useState({ profile: null, error: null });
  // What was saved last: a photo and a name can be on their way at the same time.
  const latest = useRef(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    readProfile(role, controller.signal)
      .then((profile) => {
        if (controller.signal.aborted) return;
        latest.current = profile;
        setFound({ profile, error: null });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('ProfilePage: the profile did not load', { role, status: error?.status, message: error?.serverMessage });
        setFound({ profile: null, error });
      });
    return () => controller.abort();
  }, [role, attempt]);

  function keep(saved) {
    latest.current = { ...latest.current, ...saved };
    setFound({ profile: latest.current, error: null });
    onProfile(latest.current);
  }

  const { profile, error } = found;
  if (!profile) {
    return (
      <div className={s.page}>
        <PageHead />
        {error ? (
          <LoadFailure title={copy.loadFailed} cause={apiErrorMessage(error)}
            onRetry={() => { setFound({ profile: null, error: null }); setAttempt((n) => n + 1); }} />
        ) : <p className={s.quiet} role="status">{copy.loading}</p>}
      </div>
    );
  }

  const joined = profileJoinedMonth(profile.registered_at, english);
  const store = profile.store?.name
    ? storeDisplayName({ name: profile.store.name, kind: role === 'online-manager' ? 'online' : 'branch' }, english)
    : null;
  return (
    <div className={s.page}>
      <PageHead />
      <section className={s.identity} aria-labelledby="profile-name">
        <ProfilePhoto profile={profile} imageUrl={imageUrl} copy={copy} notify={notify} onPhoto={(url) => keep({ profile_photo_url: url })}>
          <h2 id="profile-name"><bdi>{profileDisplayName(profile)}</bdi></h2>
        </ProfilePhoto>
        <dl className={s.facts}>
          <div><dt>{copy.role}</dt><dd>{copy.roles[role]}</dd></div>
          {store ? <div><dt>{copy.store}</dt><dd><bdi>{store}</bdi></dd></div> : null}
          {joined ? <div><dt>{copy.joined}</dt><dd>{joined}</dd></div> : null}
        </dl>
      </section>

      <Part id="profile-personal" title={copy.personalTitle} note={copy.personalNote}>
        <PersonalForm profile={profile} role={role} copy={copy} notify={notify} onSaved={keep} />
      </Part>
      <Part id="profile-password" title={copy.passwordTitle}
        note={role === 'store-manager' ? `${copy.passwordNote} ${copy.passwordNotePhones}` : copy.passwordNote}>
        <PasswordForm email={profile.email} role={role} copy={copy} notify={notify} />
      </Part>
      <Part id="profile-devices" title={copy.devicesTitle} note={copy.devicesNote}>
        <Devices copy={copy} english={english} notify={notify} />
      </Part>
    </div>
  );
}

/** One matter of the account: what it is and what it does at the start, its fields beside it. */
function Part({ id, title, note, children }) {
  return (
    <section className={s.part} aria-labelledby={id}>
      <header><h2 id={id}>{title}</h2><p>{note}</p></header>
      <div>{children}</div>
    </section>
  );
}
