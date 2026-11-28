import { useState } from 'react';
import { Gem } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { checkCustomerSession, customerFetch } from '../api/customerAuth.js';
import { API_CONFIG } from '../config/api.config.js';
import styles from './LoginPage.module.css';

const PAGE_LABEL = {
  cart: 'لعرض سلة التسوق',
  wishlist: 'لعرض قائمة المفضلة',
  checkout: 'لإتمام عملية الشراء',
  account: 'للوصول إلى حسابك',
  addresses: 'لإدارة عناوينك',
  'my-orders': 'لعرض طلباتك',
  'my-reviews': 'لعرض تقييماتك',
  custom: 'لطلب قطعة مخصّصة',
};

export function LoginPage({ onNavigate, onLoginSuccess, requiredFor, authLanguage = 'ar', onAuthLanguageChange }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [wrongPortal, setWrongPortal] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const english = API_CONFIG.CUSTOMER_SESSION_PREVIEW && authLanguage === 'en';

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
      if (!API_CONFIG.CUSTOMER_SESSION_PREVIEW) {
        const { token, user } = data.data;
        if (!token) throw new Error('Missing legacy credential.');
        localStorage.setItem('token', token);
        localStorage.setItem('user', JSON.stringify(user));
        if (user.type === 'admin') {
          window.location.assign('/admin/');
          return;
        }
        if (['store-manager', 'online-manager'].includes(user.type)) {
          window.location.assign('/store/');
          return;
        }
      }
      onLoginSuccess?.(data.data.user);
    } catch {
      setError(english ? 'Unable to connect. Please try again.' : 'حدث خطأ في الاتصال بالخادم');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={[styles.page, API_CONFIG.CUSTOMER_SESSION_PREVIEW ? styles.preview : ''].filter(Boolean).join(' ')} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <div className={styles.card}>
        {API_CONFIG.CUSTOMER_SESSION_PREVIEW ? <button type="button" className={styles.language} onClick={() => onAuthLanguageChange?.(english ? 'ar' : 'en')}>{english ? 'العربية' : 'English'}</button> : null}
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
          <button type="button" className={styles.forgotLink}>
            {english ? 'Forgot password?' : 'نسيت كلمة المرور؟'}
          </button>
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

        <p className={styles.divider}>{english ? 'or' : 'أو'}</p>

        <div className={styles.socialRow}>
          <button type="button" className={styles.socialBtn} disabled={isLoading}>
            Google
          </button>
          <button type="button" className={styles.socialBtn} disabled={isLoading}>
            Facebook
          </button>
        </div>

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
        {API_CONFIG.CUSTOMER_SESSION_PREVIEW ? <p className={styles.registerLink}><a href="/staff/login">{english ? 'Staff sign in' : 'دخول المدراء'}</a></p> : null}
      </div>
    </div>
  );
}

export default LoginPage;
