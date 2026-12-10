import { useCallback, useEffect, useState } from 'react';
import { Save, Lock, Eye, EyeOff, RotateCcw } from 'lucide-react';
import Button from '../components/ui/Button';
import InputField from '../components/ui/InputField';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { staffSession } from '../../../shared/browserStaffSession.mjs';
import {
  EMPTY_PASSWORD_FORM,
  EMPTY_PROFILE_FORM,
  passwordChangeError,
  passwordFormError,
  passwordPayload,
  passwordStrength,
  profileDisplayName,
  profileFormErrors,
  profileFormFromProfile,
  profileInitials,
  profileJoinedMonth,
  profileMemberSince,
  profilePayload,
  profileSaveErrors,
  staffProfileCopy,
} from '../../../shared/staffProfile.mjs';
import PrototypeVariantSwitcher from '../../../shared/PrototypeVariantSwitcher.jsx';
import usePrototypeVariant from '../../../shared/usePrototypeVariant.js';
import { ProfileHeaderFactsStrip, ProfileHeaderMasthead } from './ProfileHeaderVariants.jsx';
import styles from './ProfilePage.module.css';

// PROTOTYPE (#96): header variants; A is the header already built below.
const HEADER_VARIANT_KEYS = ['A', 'B', 'C'];
const HEADER_VARIANTS = [
  { key: 'A', name: 'Header card (current)' },
  { key: 'B', name: 'Facts strip' },
  { key: 'C', name: 'Masthead, no card' },
];

function PasswordStrengthBar({ password, labels }) {
  const strength = passwordStrength(password);
  const strengthClass = ['', styles.strengthWeak, styles.strengthMedium, styles.strengthGood, styles.strengthStrong][strength];

  if (!password) return null;

  return (
    <div className={styles.strengthWrapper} aria-live="polite">
      <div className={styles.strengthTrack} aria-hidden="true">
        {[1, 2, 3, 4].map((s) => (
          <div
            key={s}
            className={`${styles.strengthSegment} ${s <= strength ? strengthClass : ''}`}
          />
        ))}
      </div>
      {strength > 0 ? (
        <span className={`${styles.strengthLabel} ${strengthClass}`}>
          {labels[strength]}
        </span>
      ) : null}
    </div>
  );
}

function RevealButton({ shown, onToggle, copy }) {
  return (
    <button
      type="button"
      className={styles.eyeBtn}
      onClick={onToggle}
      aria-label={shown ? copy.hide : copy.show}
    >
      {shown ? <EyeOff size={16} /> : <Eye size={16} />}
    </button>
  );
}

// One profile page for the branch manager and the online manager (#91, #96):
// each role reads and saves through its own /profile routes.
export default function ProfilePage() {
  const { showToast } = useToast();
  const { user } = useAuth();
  const { request } = useStoreManager();
  const { preferences } = useAuthPreferences();
  const [headerVariant, setHeaderVariant] = usePrototypeVariant(HEADER_VARIANT_KEYS);
  const english = preferences.language === 'en';
  const copy = staffProfileCopy(english);
  const role = user?.role === 'online-manager' ? 'online-manager' : 'store-manager';

  // { status: 'loading' | 'ready' | 'error', profile }
  const [loadState, setLoadState] = useState({ status: 'loading', profile: null });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [personal, setPersonal] = useState(EMPTY_PROFILE_FORM);
  const [personalErrors, setPersonalErrors] = useState({});
  const [savingPersonal, setSavingPersonal] = useState(false);

  const [passwords, setPasswords] = useState(EMPTY_PASSWORD_FORM);
  const [shown, setShown] = useState({ current: false, newPass: false, confirm: false });
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request('profile', controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setLoadState({ status: 'ready', profile: data?.profile ?? null });
        setPersonal(profileFormFromProfile(data?.profile));
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('ProfilePage: failed to load profile', { role, status: error?.status, message: error?.message });
        setLoadState({ status: 'error', profile: null });
      });
    return () => controller.abort();
  }, [request, role, loadAttempt]);

  const reload = useCallback(() => {
    setLoadState({ status: 'loading', profile: null });
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  function setPersonalField(field, value) {
    setPersonal((prev) => ({ ...prev, [field]: value }));
    setPersonalErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function savePersonal() {
    const errors = profileFormErrors(personal, copy);
    setPersonalErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setSavingPersonal(true);
    try {
      const data = await request('updateProfile', profilePayload(personal));
      setLoadState({ status: 'ready', profile: data?.profile ?? null });
      setPersonal(profileFormFromProfile(data?.profile));
      showToast({ message: copy.saved, type: 'success' });
    } catch (error) {
      console.error('ProfilePage.savePersonal: profile update failed', { role, status: error?.status, message: error?.message });
      const { message, fields } = profileSaveErrors(error, copy);
      setPersonalErrors(fields);
      showToast({ message, type: 'error' });
    } finally {
      setSavingPersonal(false);
    }
  }

  async function changePassword() {
    const problem = passwordFormError(passwords, copy);
    if (problem) {
      showToast({ message: problem, type: 'warning' });
      return;
    }
    setSavingPassword(true);
    try {
      await request('updatePassword', passwordPayload(passwords));
    } catch (error) {
      console.error('ProfilePage.changePassword: password update failed', { role, status: error?.status, message: error?.message });
      showToast({ message: passwordChangeError(error, copy), type: 'error' });
      setSavingPassword(false);
      return;
    }
    // The server revoked every session of this account, this tab's included;
    // rechecking the session returns the dashboard to the sign-in form.
    setPasswords(EMPTY_PASSWORD_FORM);
    showToast({ message: copy.passwordChanged, type: 'success' });
    void staffSession.check();
  }

  if (loadState.status === 'loading') {
    return (
      <div className={styles.page}>
        <p className={styles.statusText} role="status">{copy.loading}</p>
      </div>
    );
  }

  if (loadState.status === 'error') {
    return (
      <div className={styles.page}>
        <div className={styles.statusBox} role="alert">
          <p className={styles.statusText}>{copy.loadFailed}</p>
          <Button variant="outline" size="sm" onClick={reload}>
            <RotateCcw size={16} />
            {copy.retry}
          </Button>
        </div>
      </div>
    );
  }

  const profile = loadState.profile;
  const initials = profileInitials(profile);
  const since = profileMemberSince(profile?.registered_at, english);
  const joined = profileJoinedMonth(profile?.registered_at, english);

  return (
    <div className={styles.page}>
      {/* Profile Header (PROTOTYPE #96: variants B and C) */}
      {headerVariant === 'B' ? (
        <ProfileHeaderFactsStrip profile={profile} role={role} copy={copy} initials={initials} joined={joined} />
      ) : headerVariant === 'C' ? (
        <ProfileHeaderMasthead profile={profile} role={role} copy={copy} initials={initials} joined={joined} />
      ) : (
        <div className={styles.profileHeader}>
          <div className={styles.avatarCircle} aria-hidden="true">
            <span className={styles.avatarInitials}>{initials}</span>
          </div>
          <div className={styles.profileInfo}>
            <h2 className={styles.profileName}>{profileDisplayName(profile)}</h2>
            <p className={styles.profileEmail} dir="ltr">{profile?.email}</p>
            <dl className={styles.profileMeta}>
              <div className={styles.profileFact}>
                <dt className="visually-hidden">{copy.role}</dt>
                <dd className={styles.profileRole}>{copy.roles[role]}</dd>
              </div>
              {profile?.store?.name ? (
                <div className={styles.profileFact}>
                  <dt className={styles.profileFactLabel}>{copy.store}</dt>
                  <dd className={styles.profileFactValue}>{profile.store.name}</dd>
                </div>
              ) : null}
              {since ? (
                <div className={styles.profileFact}>
                  <dd className={styles.profileSince}>{since}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </div>
      )}

      {/* Section 1: Personal Info */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h3 className={styles.cardTitle}>{copy.personalTitle}</h3>
        </div>
        <div className={styles.cardBody}>
          <div className={styles.formGrid}>
            <InputField
              label={copy.firstName}
              value={personal.firstName}
              error={personalErrors.firstName}
              onChange={(e) => setPersonalField('firstName', e.target.value)}
            />
            <InputField
              label={copy.lastName}
              value={personal.lastName}
              error={personalErrors.lastName}
              onChange={(e) => setPersonalField('lastName', e.target.value)}
            />
            <InputField
              label={copy.email}
              type="email"
              dir="ltr"
              value={personal.email}
              error={personalErrors.email}
              onChange={(e) => setPersonalField('email', e.target.value)}
            />
            <InputField
              label={copy.phone}
              type="tel"
              dir="ltr"
              value={personal.phone}
              error={personalErrors.phone}
              onChange={(e) => setPersonalField('phone', e.target.value)}
            />
            <InputField
              label={copy.address}
              value={personal.address}
              error={personalErrors.address}
              onChange={(e) => setPersonalField('address', e.target.value)}
            />
          </div>
          <div className={styles.uploadAvatar}>
            <div className={styles.avatarSmall} aria-hidden="true">{initials}</div>
            <div className={styles.uploadInfo}>
              <span className={styles.uploadLabel}>{copy.avatarLabel}</span>
              <span id="avatar-upload-unavailable" className={styles.uploadHint}>{copy.avatarUnavailable}</span>
              <Button
                variant="outline"
                size="sm"
                disabled
                aria-describedby="avatar-upload-unavailable"
              >
                {copy.avatarButton}
              </Button>
            </div>
          </div>
          <div className={styles.cardFooter}>
            <Button variant="primary" onClick={savePersonal} disabled={savingPersonal}>
              <Save size={16} />
              {savingPersonal ? copy.saving : copy.save}
            </Button>
          </div>
        </div>
      </div>

      {/* Section 2: Password */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h3 className={styles.cardTitle}>{copy.passwordTitle}</h3>
        </div>
        <div className={styles.cardBody}>
          <div className={styles.formGrid}>
            <InputField
              label={copy.currentPassword}
              type={shown.current ? 'text' : 'password'}
              autoComplete="current-password"
              value={passwords.current}
              onChange={(e) => setPasswords((p) => ({ ...p, current: e.target.value }))}
              suffix={<RevealButton shown={shown.current} copy={copy} onToggle={() => setShown((s) => ({ ...s, current: !s.current }))} />}
            />
            <InputField
              label={copy.newPassword}
              type={shown.newPass ? 'text' : 'password'}
              autoComplete="new-password"
              value={passwords.newPass}
              onChange={(e) => setPasswords((p) => ({ ...p, newPass: e.target.value }))}
              suffix={<RevealButton shown={shown.newPass} copy={copy} onToggle={() => setShown((s) => ({ ...s, newPass: !s.newPass }))} />}
            />
            <InputField
              label={copy.confirmPassword}
              type={shown.confirm ? 'text' : 'password'}
              autoComplete="new-password"
              value={passwords.confirm}
              onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))}
              suffix={<RevealButton shown={shown.confirm} copy={copy} onToggle={() => setShown((s) => ({ ...s, confirm: !s.confirm }))} />}
            />
          </div>
          <PasswordStrengthBar password={passwords.newPass} labels={copy.strength} />
          <div className={styles.cardFooter}>
            <Button variant="primary" onClick={changePassword} disabled={savingPassword}>
              <Lock size={16} />
              {savingPassword ? copy.updatingPassword : copy.updatePassword}
            </Button>
          </div>
        </div>
      </div>
      <PrototypeVariantSwitcher variants={HEADER_VARIANTS} current={headerVariant} onChange={setHeaderVariant} />
    </div>
  );
}
