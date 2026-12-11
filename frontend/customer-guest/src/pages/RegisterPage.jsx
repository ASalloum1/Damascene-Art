import { useState } from 'react';
import { Gem } from 'lucide-react';
import { API_CONFIG } from '../config/api.config.js';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { customerFetch } from '../api/customerAuth.js';
import { AuthPreferenceControls } from '../../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './RegisterPage.module.css';
import authStyles from './LoginPage.module.css';
import { lazy } from 'react';
import { createVariantPage } from '../prototype/createVariantPage.jsx';

// Variant A: the current page, unchanged (#250 prototype).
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
  const english = preferences.language === 'en';

  const handleRegister = async () => {
    // Reset error state
    setError('');

    // Validate inputs
    if (!firstName || !lastName || !email || !phone || !address || !password || !confirmPassword) {
      setError(english ? 'Complete all fields.' : 'يرجى ملء جميع الحقول');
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

      const data = await response.json();

      if (!response.ok) {
        setError(english ? 'Unable to create the account. Check your details and try again.' : (data.message || 'فشل إنشاء الحساب'));
        return;
      }

      // Registration successful - redirect to login
      onNavigate?.('login');
    } catch {
      setError(english ? 'Unable to connect. Please try again.' : 'حدث خطأ في الاتصال بالخادم');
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
            onChange={(e) => setEmail(e.target.value)}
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
  { key: 'C', name: { ar: 'خطوتان بتبويبين', en: 'Two steps with tabs' }, Component: lazy(() => import('./prototype-250/register/RegisterC.jsx')) },
]);

export function RegisterPage(props) {
  return <RegisterPageVariants {...props} />;
}

export default RegisterPage;
