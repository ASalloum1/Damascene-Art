import { useState } from 'react';
import { Gem } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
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

function redirectForActor(user, onLoginSuccess) {
  const type = String(user?.type || '').toLowerCase();
  const actorType = String(user?.actor_type || '').toLowerCase();

  if (type === 'admin' || actorType === 'admin') {
    window.location.assign(new URL('/admin/', window.location.origin).toString());
    return;
  }

  if (
    type === 'store_manager' ||
    type === 'store-manager' ||
    type === 'online_manager' ||
    type === 'online-manager' ||
    actorType === 'store_manager' ||
    actorType === 'store-manager' ||
    actorType === 'online_manager' ||
    actorType === 'online-manager'
  ) {
    window.location.assign(new URL('/store/', window.location.origin).toString());
    return;
  }

  if (typeof onLoginSuccess === 'function') {
    onLoginSuccess();
    return;
  }

  window.location.assign(new URL('/', window.location.origin).toString());
}

export function LoginPage({ onNavigate, onLoginSuccess, requiredFor }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const authHint = requiredFor
    ? `يُرجى تسجيل الدخول ${PAGE_LABEL[requiredFor] ?? 'للمتابعة'}`
    : null;

  const handleLogin = async () => {
    // Reset error state
    setError('');

    // Validate inputs
    if (!email || !password) {
      setError('يرجى ملء جميع الحقول');
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch(
        `${baseUrl}/api/login`,
        buildRequestInit({
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
          }),
        }),
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(data.message || 'فشل تسجيل الدخول');
        return;
      }

      const token = data?.data?.token;
      const user = data?.data?.user;

      if (token) {
        localStorage.setItem('token', token);
      } else {
        localStorage.removeItem('token');
      }

      if (user) {
        localStorage.setItem('user', JSON.stringify(user));
      }

      redirectForActor(user, onLoginSuccess);
    } catch {
      setError('حدث خطأ في الاتصال بالخادم');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <Gem size={48} className={styles.gemIcon} />
        <h2 className={styles.heading}>تسجيل الدخول</h2>

        {authHint ? (
          <div className={styles.authHint} role="status" aria-live="polite">
            {authHint}
          </div>
        ) : null}

        {error ? <div className={styles.errorMessage}>{error}</div> : null}

        <div className={styles.fieldStack}>
          <InputField
            label="البريد الإلكتروني"
            type="email"
            placeholder="email@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <InputField
            label="كلمة المرور"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <div className={styles.rememberRow}>
          <label className={styles.rememberLabel}>
            <input type="checkbox" />
            تذكرني
          </label>
          <button type="button" className={styles.forgotLink}>
            نسيت كلمة المرور؟
          </button>
        </div>

        <Button 
          variant="primary" 
          full 
          onClick={handleLogin}
          disabled={isLoading}
        >
          {isLoading ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول'}
        </Button>

        <p className={styles.divider}>— أو —</p>

        <div className={styles.socialRow}>
          <button type="button" className={styles.socialBtn} disabled={isLoading}>
            Google
          </button>
          <button type="button" className={styles.socialBtn} disabled={isLoading}>
            Facebook
          </button>
        </div>

        <p className={styles.registerLink}>
          ليس لديك حساب؟{' '}
          <button
            type="button"
            className={styles.registerBtn}
            onClick={() => onNavigate?.('register')}
            disabled={isLoading}
          >
            سجّل الآن
          </button>
        </p>
      </div>
    </div>
  );
}

export default LoginPage;
