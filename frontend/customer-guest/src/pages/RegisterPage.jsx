import { useState } from 'react';
import { Gem } from 'lucide-react';
import { API_CONFIG } from '../config/api.config.js';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { customerFetch } from '../api/customerAuth.js';
import { useToast } from '../components/toastContext.js';
import { customerErrorMessage, readCustomerResponse } from '../utils/customerApi.js';
import { AuthPreferenceControls } from '../../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './RegisterPage.module.css';
import authStyles from './LoginPage.module.css';
import { lazy } from 'react';
import { createVariantPage } from '../prototype/createVariantPage.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// #243 round 2: the server names each refused field with a rule code (`error_codes`, see
// docs/api.md). A taken email is a Toast plus a mark under the field (a Toast only informs and
// has no action, ADR 0034; the page's own «سجّل الدخول» stays below the form);
// a too long or invalid email is a field error; anything else is a Toast.
const EMAIL_FIELD_COPY = {
  taken: { ar: 'مسجّل مسبقاً', en: 'Already registered' },
  too_long: { ar: 'البريد الإلكتروني أطول من المسموح.', en: 'This email is too long.' },
  invalid: { ar: 'أدخل بريداً إلكترونياً صحيحاً.', en: 'Enter a valid email address.' },
};
const TAKEN_TOAST = {
  message: {
    ar: 'هذا البريد الإلكتروني مسجّل مسبقاً، سجّل الدخول أو استخدم بريداً آخر.',
    en: 'This email is already registered. Sign in or use another email.',
  },
  // Owner decision Q52: about 8 seconds, longer than the usual 4.
  duration: 8000,
};
const DISMISS_LABEL = { ar: 'إغلاق الإشعار', en: 'Close' };
const REGISTER_COPY = {
  byCode: {
    rate_limited: {
      ar: 'محاولات كثيرة لإنشاء حساب، انتظر بضع دقائق ثم أعد المحاولة.',
      en: 'Too many attempts to create an account. Wait a few minutes and try again.',
    },
  },
  byStatus: {
    422: {
      ar: 'تعذّر إنشاء الحساب، راجع بياناتك ثم أعد المحاولة.',
      en: 'Unable to create the account. Check your details and try again.',
    },
  },
  fallback: { ar: 'فشل إنشاء الحساب.', en: 'Unable to create the account. Try again.' },
};

function RegisterPageA({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailIssue, setEmailIssue] = useState('');
  const { showToast } = useToast();
  const english = preferences.language === 'en';
  const lang = english ? 'en' : 'ar';

  const handleRegister = async () => {
    // Reset error state
    setError('');
    setEmailIssue('');

    // Validate inputs
    if (!firstName || !lastName || !email || !phone || !address || !password || !confirmPassword) {
      setError(english ? 'Complete all fields.' : 'يرجى ملء جميع الحقول');
      return;
    }

    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailIssue('invalid');
      return;
    }

    if (password !== confirmPassword) {
      setError(english ? 'Passwords do not match.' : 'كلمة المرور غير متطابقة');
      return;
    }

    if (password.length < 8) {
      setError(english ? 'Password must be at least 8 characters.' : 'كلمة المرور يجب أن تكون 8 أحرف على الأقل');
      return;
    }

    setIsLoading(true);

    try {
      const response = await customerFetch(`${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.register}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: `${firstName} ${lastName}`,
          phone,
          email,
          password,
          password_confirmation: confirmPassword,
          address,
        }),
      }, { purpose: 'guest' });
      await readCustomerResponse(response, { ...REGISTER_COPY, lang });

      // Registration successful - redirect to login
      onNavigate?.('login');
    } catch (err) {
      const emailCode = err?.status === 422 ? err.body?.error_codes?.email : undefined;
      if (emailCode === 'taken') {
        setEmailIssue('taken');
        showToast({
          message: TAKEN_TOAST.message[lang],
          type: 'error',
          duration: TAKEN_TOAST.duration,
          dismissLabel: DISMISS_LABEL[lang],
          lang,
        });
      } else if (EMAIL_FIELD_COPY[emailCode]) {
        setEmailIssue(emailCode);
      } else {
        console.error('RegisterPage.handleRegister: registration failed', { status: err?.status, serverMessage: err?.serverMessage });
        showToast({
          message: customerErrorMessage(err, { ...REGISTER_COPY, lang }),
          type: 'error',
          dismissLabel: DISMISS_LABEL[lang],
          lang,
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={`${styles.page} ${authStyles.preview} auth-theme-surface`} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <div className={`${styles.card} auth-theme-card`}>
        <AuthPreferenceControls />
        <Gem size={48} className={styles.gemIcon} />
        <h2 className={styles.heading}>{english ? 'Create an account' : 'إنشاء حساب جديد'}</h2>

        {error ? <div className={styles.errorMessage} role="alert">{error}</div> : null}

        <div className={styles.fieldStack}>
          <div className={styles.twoCol}>
            <InputField
              label={english ? 'First name' : 'الاسم الأول'}
              placeholder="أحمد"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
            <InputField
              label={english ? 'Last name' : 'اسم العائلة'}
              placeholder="الشامي"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </div>

          <InputField
            label={english ? 'Email address' : 'البريد الإلكتروني'}
            type="email"
            placeholder="email@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setEmailIssue('');
            }}
            error={EMAIL_FIELD_COPY[emailIssue]?.[lang]}
          />
          <InputField
            label={english ? 'Phone number' : 'رقم الهاتف'}
            type="tel"
            placeholder="0987654321"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <InputField
            label={english ? 'Address' : 'العنوان'}
            type="text"
            placeholder="دمشق"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <InputField
            label={english ? 'Password' : 'كلمة المرور'}
            type="password"
            placeholder={english ? 'At least 8 characters' : '8 أحرف على الأقل'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <InputField
            label={english ? 'Confirm password' : 'تأكيد كلمة المرور'}
            type="password"
            placeholder="••••••••"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </div>

        <Button
          className={`${styles.submit} ${authStyles.submitButton}`}
          variant="primary"
          full
          onClick={handleRegister}
          disabled={isLoading}
        >
          {isLoading ? (english ? 'Creating account...' : 'جاري إنشاء الحساب...') : (english ? 'Create account' : 'إنشاء حساب')}
        </Button>

        <p className={styles.loginLink}>
          {english ? 'Already have an account?' : 'لديك حساب؟'}{' '}
          <button
            type="button"
            className={styles.loginBtn}
            onClick={() => onNavigate?.('login')}
            disabled={isLoading}
          >
            {english ? 'Sign in' : 'سجّل الدخول'}
          </button>
        </p>
      </div>
    </div>
  );
}

// PROTOTYPE ONLY (#250): ?variant=A|B|C picks the design; the switcher shows in development.
const RegisterPageVariants = createVariantPage('register', [
  { key: 'A', name: { ar: 'البطاقة الحالية', en: 'Current card' }, Component: RegisterPageA },
  { key: 'B', name: { ar: 'لوحة مقسومة بمجموعات', en: 'Split panel, grouped' }, Component: lazy(() => import('./prototype-250/register/RegisterB.jsx')) },
]);

export function RegisterPage(props) {
  return <RegisterPageVariants {...props} />;
}

export default RegisterPage;
