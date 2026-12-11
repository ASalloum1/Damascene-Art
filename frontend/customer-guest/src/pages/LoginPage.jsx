import { useState } from 'react';
import { Gem } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { checkCustomerSession, customerFetch } from '../api/customerAuth.js';
import { API_CONFIG } from '../config/api.config.js';
import { AuthPreferenceControls } from '../../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './LoginPage.module.css';
import { lazy } from 'react';
import { createVariantPage } from '../prototype/createVariantPage.jsx';

const PAGE_LABEL = {
  cart: 'لعرض سلة التسوق',
  wishlist: 'لعرض قائمة المفضلة',
  checkout: 'لإتمام عملية الشراء',
  account: 'للوصول إلى حسابك',
  addresses: 'لإدارة عناوينك',
  'my-orders': 'لعرض طلباتك',
  'my-reviews': 'لعرض تقييماتك',
  product: 'لتقييم المنتج',
  custom: 'لطلب قطعة مخصّصة',
};

// Variant A: the current page, unchanged (#250 prototype).
function LoginPageA({ onNavigate, onLoginSuccess, requiredFor }) {
  const { baseUrl, buildRequestInit } = useApi();
  const { preferences } = useAuthPreferences();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [wrongPortal, setWrongPortal] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const english = preferences.language === 'en';

  const authHint = requiredFor
    ? english ? 'Sign in to continue.' : `يُرجى تسجيل الدخول ${PAGE_LABEL[requiredFor] ?? 'للمتابعة'}`
    : null;

  const handleLogin = async () => {
    // Reset error state
    setError('');
    setWrongPortal(false);

    // Validate inputs
    if (!email || !password) {
      setError(english ? 'Enter your email and password.' : 'يرجى ملء جميع الحقول');
      return;
    }

    setIsLoading(true);

    try {
      const response = await customerFetch(
        `${baseUrl}${API_CONFIG.ENDPOINTS.login}`,
        buildRequestInit({
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            remember,
          }),
        }), { purpose: 'guest' },
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (data.code === 'already_authenticated') checkCustomerSession();
        setWrongPortal(data.code === 'wrong_portal');
        setError(data.code === 'wrong_portal' ? (english ? 'This account belongs to the staff portal.' : 'هذا الحساب مخصّص للمدراء.')
          : data.code === 'account_disabled' ? (english ? 'This account is disabled.' : 'هذا الحساب معطّل.')
            : response.status === 401 ? (english ? 'Email or password is incorrect.' : 'البريد الإلكتروني أو كلمة المرور غير صحيحة.')
              : (english ? 'Unable to sign in. Please try again.' : 'تعذّر تسجيل الدخول، حاول مرة أخرى.'));
        return;
      }
      if (!data?.data?.user) throw new Error('Missing customer identity.');
      onLoginSuccess?.(data.data.user);
    } catch {
      setError(english ? 'Unable to connect. Please try again.' : 'حدث خطأ في الاتصال بالخادم');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={`${styles.page} ${styles.preview} auth-theme-surface`} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <div className={`${styles.card} auth-theme-card`}>
        <AuthPreferenceControls />
        <Gem size={48} className={styles.gemIcon} />
        <h2 className={styles.heading}>{english ? 'Sign in' : 'تسجيل الدخول'}</h2>

        {authHint ? (
          <div className={styles.authHint} role="status" aria-live="polite">
            {authHint}
          </div>
        ) : null}

        {error ? <div className={styles.errorMessage} role="alert">{error} {wrongPortal ? <a href="/staff/login">{english ? 'Staff sign in' : 'دخول المدراء'}</a> : null}</div> : null}

        <div className={styles.fieldStack}>
          <InputField
            label={english ? 'Email address' : 'البريد الإلكتروني'}
            type="email"
            placeholder="email@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <InputField
            label={english ? 'Password' : 'كلمة المرور'}
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <div className={styles.rememberRow}>
          <label className={styles.rememberLabel}>
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
            {english ? 'Remember me' : 'تذكرني'}
          </label>
        </div>

        <Button 
          variant="primary" 
          className={styles.submitButton}
          full 
          onClick={handleLogin}
          disabled={isLoading}
        >
          {isLoading ? (english ? 'Signing in...' : 'جاري تسجيل الدخول...') : (english ? 'Sign in' : 'تسجيل الدخول')}
        </Button>

        <p className={styles.registerLink}>
          {english ? 'No account?' : 'ليس لديك حساب؟'}{' '}
          <button
            type="button"
            className={styles.registerBtn}
            onClick={() => onNavigate?.('register')}
            disabled={isLoading}
          >
            {english ? 'Register' : 'سجّل الآن'}
          </button>
        </p>
        <p className={styles.registerLink}><a href="/staff/login">{english ? 'Staff sign in' : 'دخول المدراء'}</a></p>
      </div>
    </div>
  );
}

// PROTOTYPE ONLY (#250): ?variant=A|B|C picks the design; the switcher shows in development.
const LoginPageVariants = createVariantPage('login', [
  { key: 'A', name: { ar: 'البطاقة الحالية', en: 'Current card' }, Component: LoginPageA },
  { key: 'B', name: { ar: 'لوحة مقسومة', en: 'Split panel' }, Component: lazy(() => import('./prototype-250/login/LoginB.jsx')) },
  { key: 'C', name: { ar: 'صفحة مفتوحة بتبويبين', en: 'Open page with tabs' }, Component: lazy(() => import('./prototype-250/login/LoginC.jsx')) },
]);

export function LoginPage(props) {
  return <LoginPageVariants {...props} />;
}

export default LoginPage;
