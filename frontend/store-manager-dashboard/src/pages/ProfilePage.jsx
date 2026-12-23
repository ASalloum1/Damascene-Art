import { useCallback, useEffect, useRef, useState } from 'react';
import { Save, Lock, Eye, EyeOff } from 'lucide-react';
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
  profileFormErrors,
  profileFormFromProfile,
  profileInitials,
  profileJoinedMonth,
  profilePayload,
  profileSaveErrors,
  staffProfileCopy,
} from '../../../shared/staffProfile.mjs';
import ProfileHeader from './ProfileHeader.jsx';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { focusFirstInvalid } from '../../../shared/focusFirstInvalid.mjs';
import LoadFailure from '../../../shared/LoadFailure.jsx';
import { passwordFieldErrors } from '../../../shared/passwordFieldErrors.mjs';
import '../../../shared/staffSurface.css';
import styles from './ProfilePage.module.css';
import { draftChanged } from '../../../shared/draftChanged.mjs';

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
  const { user, replaceProfile } = useAuth();
  const { request } = useStoreManager();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const copy = staffProfileCopy(english);
  const role = user?.role === 'online-manager' ? 'online-manager' : 'store-manager';

  // { status: 'loading' | 'ready' | 'error', profile, error }
  const [loadState, setLoadState] = useState({ status: 'loading', profile: null });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [personal, setPersonal] = useState(EMPTY_PROFILE_FORM);
  const [personalErrors, setPersonalErrors] = useState({});
  const [savingPersonal, setSavingPersonal] = useState(false);

  const [passwords, setPasswords] = useState(EMPTY_PASSWORD_FORM);
  const [shown, setShown] = useState({ current: false, newPass: false, confirm: false });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [savingPassword, setSavingPassword] = useState(false);

  const personalCard = useRef(null);
  const passwordCard = useRef(null);
  const savedPersonal = profileFormFromProfile(loadState.profile);
  const personalEdited = draftChanged(personal, savedPersonal);
  const passwordsEdited = Object.values(passwords).some(Boolean);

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
        setLoadState({ status: 'error', profile: null, error });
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

  function setPasswordField(field, value) {
    setPasswords((prev) => ({ ...prev, [field]: value }));
    setPasswordErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  async function savePersonal() {
    const errors = profileFormErrors(personal, copy);
    setPersonalErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstInvalid(personalCard);
      return;
    }
    setSavingPersonal(true);
    try {
      const data = await request('updateProfile', profilePayload(personal));
      replaceProfile(data?.profile);
      setLoadState({ status: 'ready', profile: data?.profile ?? null });
      setPersonal(profileFormFromProfile(data?.profile));
      showToast({ message: copy.saved, type: 'success' });
    } catch (error) {
      console.error('ProfilePage.savePersonal: profile update failed', { role, status: error?.status, message: error?.message });
      const { message, fields } = profileSaveErrors(error, copy);
      setPersonalErrors(fields);
      focusFirstInvalid(personalCard);
      showToast({ message, type: 'error' });
    } finally {
      setSavingPersonal(false);
    }
  }

  async function changePassword() {
    const problem = passwordFormError(passwords, copy);
    if (problem) {
      setPasswordErrors(passwordFieldErrors(problem, passwords, copy));
      focusFirstInvalid(passwordCard);
      return;
    }
    setSavingPassword(true);
    try {
      await request('updatePassword', passwordPayload(passwords));
    } catch (error) {
      console.error('ProfilePage.changePassword: password update failed', { role, status: error?.status, message: error?.message });
      const message = passwordChangeError(error, copy);
      const fields = passwordFieldErrors(message, passwords, copy);
      setPasswordErrors(fields);
      if (Object.keys(fields).length > 0) focusFirstInvalid(passwordCard);
      else showToast({ message, type: 'error' });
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
      <div className={`${styles.page} staff-surface`}>
        <p className={styles.statusText} role="status">{copy.loading}</p>
      </div>
    );
  }

  if (loadState.status === 'error') {
    return (
      <div className={`${styles.page} staff-surface`}>
        <LoadFailure
          title={copy.loadFailed}
          cause={apiErrorMessage(loadState.error, { lang: preferences.language })}
          onRetry={reload}
        />
      </div>
    );
  }

  const profile = loadState.profile;
  const initials = profileInitials(profile);
  const joined = profileJoinedMonth(profile?.registered_at, english);

  return (
    <div className={`${styles.page} staff-surface`}>
      <ProfileHeader profile={profile} role={role} english={english} copy={copy} initials={initials} joined={joined} />

      {/* Section 1: Personal Info */}
      <div ref={personalCard} className={styles.card} data-edited={personalEdited}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>{copy.personalTitle}</h2>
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
      <div ref={passwordCard} className={styles.card} data-edited={passwordsEdited}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>{copy.passwordTitle}</h2>
        </div>
        <div className={styles.cardBody}>
          <div className={styles.formGrid}>
            <InputField
              dir="ltr"
              label={copy.currentPassword}
              type={shown.current ? 'text' : 'password'}
              autoComplete="current-password"
              value={passwords.current}
              error={passwordErrors.current}
              onChange={(e) => setPasswordField('current', e.target.value)}
              suffix={<RevealButton shown={shown.current} copy={copy} onToggle={() => setShown((s) => ({ ...s, current: !s.current }))} />}
            />
            <InputField
              dir="ltr"
              label={copy.newPassword}
              type={shown.newPass ? 'text' : 'password'}
              autoComplete="new-password"
              value={passwords.newPass}
              error={passwordErrors.newPass}
              onChange={(e) => setPasswordField('newPass', e.target.value)}
              suffix={<RevealButton shown={shown.newPass} copy={copy} onToggle={() => setShown((s) => ({ ...s, newPass: !s.newPass }))} />}
            />
            <InputField
              dir="ltr"
              label={copy.confirmPassword}
              type={shown.confirm ? 'text' : 'password'}
              autoComplete="new-password"
              value={passwords.confirm}
              error={passwordErrors.confirm}
              onChange={(e) => setPasswordField('confirm', e.target.value)}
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
    </div>
  );
}
