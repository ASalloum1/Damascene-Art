import { useCallback, useEffect, useRef, useState } from 'react';
import { User, Save, Lock, Eye, EyeOff } from 'lucide-react';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import InputField from '../../components/ui/InputField.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAdmin } from '../../context/adminContext.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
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
  profileMemberSince,
  profilePayload,
  profileSaveErrors,
  staffProfileCopy,
} from '../../../../shared/staffProfile.mjs';
import { fetchProfile, updatePassword, updateProfile } from '../../api/adminApi.js';
import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { focusFirstInvalid } from '../../../../shared/focusFirstInvalid.mjs';
import LoadFailure from '../../../../shared/LoadFailure.jsx';
import { passwordFieldErrors } from '../../../../shared/passwordFieldErrors.mjs';
import '../../../../shared/staffSurface.css';
import styles from './AdminProfile.module.css';
import { draftChanged } from '../../../../shared/draftChanged.mjs';

const STRENGTH_COLORS = ['', 'var(--color-red)', 'var(--color-orange)', 'var(--color-blue)', 'var(--color-green)'];

function PasswordStrengthBar({ password, labels }) {
  const strength = passwordStrength(password);
  if (!password) return null;

  return (
    <div className={styles.strengthWrapper} aria-live="polite">
      <div className={styles.strengthTrack} aria-hidden="true">
        {[1, 2, 3, 4].map((s) => (
          <div
            key={s}
            className={styles.strengthSegment}
            style={{ backgroundColor: s <= strength ? STRENGTH_COLORS[strength] : 'var(--color-cream-dark)' }}
          />
        ))}
      </div>
      {strength > 0 ? (
        <span className={styles.strengthLabel} style={{ color: STRENGTH_COLORS[strength] }}>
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

export default function AdminProfilePage() {
  const { showToast } = useToast();
  const { retry: recheckSession, replaceProfile } = useAdmin();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const copy = staffProfileCopy(english);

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
    fetchProfile({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setLoadState({ status: 'ready', profile: data?.profile ?? null });
        setPersonal(profileFormFromProfile(data?.profile));
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('AdminProfilePage: failed to load profile', { status: error?.status, message: error?.message });
        setLoadState({ status: 'error', profile: null, error });
      });
    return () => controller.abort();
  }, [loadAttempt]);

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
      const data = await updateProfile(profilePayload(personal));
      replaceProfile(data?.profile);
      setLoadState({ status: 'ready', profile: data?.profile ?? null });
      setPersonal(profileFormFromProfile(data?.profile));
      showToast({ message: copy.saved, type: 'success' });
    } catch (error) {
      console.error('AdminProfilePage.savePersonal: profile update failed', { status: error?.status, message: error?.message });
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
      await updatePassword(passwordPayload(passwords));
    } catch (error) {
      console.error('AdminProfilePage.changePassword: password update failed', { status: error?.status, message: error?.message });
      const message = passwordChangeError(error, copy);
      const fields = passwordFieldErrors(message, passwords, copy);
      setPasswordErrors(fields);
      if (Object.keys(fields).length > 0) focusFirstInvalid(passwordCard);
      else showToast({ message, type: 'error' });
      setSavingPassword(false);
      return;
    }
    // The server revoked every session of this account, this tab's included;
    // rechecking the session returns the panel to the sign-in form.
    setPasswords(EMPTY_PASSWORD_FORM);
    showToast({ message: copy.passwordChanged, type: 'success' });
    recheckSession();
  }

  if (loadState.status === 'loading') {
    return (
      <div className={`${styles.page} staff-surface page-enter`}>
        <p className={styles.statusText} role="status">{copy.loading}</p>
      </div>
    );
  }

  if (loadState.status === 'error') {
    return (
      <div className={`${styles.page} staff-surface page-enter`}>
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
  const since = profileMemberSince(profile?.registered_at, english);

  return (
    <div className={`${styles.page} staff-surface page-enter`}>
      {/* Profile Header */}
      <div className={styles.profileHeader}>
        <div className={styles.avatarCircle} aria-hidden="true">
          <span className={styles.avatarInitials}>{initials}</span>
        </div>
        <div className={styles.profileInfo}>
          <h1 className={styles.profileName}><bdi>{profileDisplayName(profile)}</bdi></h1>
          <p className={styles.profileEmail}><bdi dir="ltr">{profile?.email}</bdi></p>
          <div className={styles.profileMeta}>
            <Badge text={copy.roles.admin} variant="gold" />
            {since ? <span className={styles.profileSince}>{since}</span> : null}
          </div>
        </div>
      </div>

      {/* Section 1: Personal Info */}
      <div ref={personalCard} className={styles.card} data-edited={personalEdited}>
        <div className={styles.cardHeader}>
          <div className={styles.cardHeaderIcon}>
            <User size={18} strokeWidth={1.8} />
          </div>
          <h2 className={styles.cardTitle}>{copy.personalTitle}</h2>
        </div>
        <div className={styles.cardBody}>
          <div className={styles.formGrid}>
            <InputField
              label={copy.firstName}
              value={personal.firstName}
              error={personalErrors.firstName}
              required
              onChange={(e) => setPersonalField('firstName', e.target.value)}
            />
            <InputField
              label={copy.lastName}
              value={personal.lastName}
              error={personalErrors.lastName}
              required
              onChange={(e) => setPersonalField('lastName', e.target.value)}
            />
            <InputField
              label={copy.email}
              type="email"
              dir="ltr"
              value={personal.email}
              error={personalErrors.email}
              required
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
              <span id="admin-avatar-upload-unavailable" className={styles.uploadHint}>{copy.avatarUnavailable}</span>
              <Button variant="outline" size="sm" disabled aria-describedby="admin-avatar-upload-unavailable">
                {copy.avatarButton}
              </Button>
            </div>
          </div>
          <div className={styles.cardFooter}>
            <Button variant="primary" icon={Save} onClick={savePersonal} disabled={savingPersonal}>
              {savingPersonal ? copy.saving : copy.save}
            </Button>
          </div>
        </div>
      </div>

      {/* Section 2: Password */}
      <div ref={passwordCard} className={styles.card} data-edited={passwordsEdited}>
        <div className={styles.cardHeader}>
          <div className={[styles.cardHeaderIcon, styles.cardHeaderIconBlue].join(' ')}>
            <Lock size={18} strokeWidth={1.8} />
          </div>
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
            <Button variant="primary" icon={Lock} onClick={changePassword} disabled={savingPassword}>
              {savingPassword ? copy.updatingPassword : copy.updatePassword}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
