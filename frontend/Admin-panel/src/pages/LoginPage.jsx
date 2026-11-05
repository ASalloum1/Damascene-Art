import { useState } from 'react';
import { Box, LogIn } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import InputField from '../components/ui/InputField.jsx';
import { ApiError, describeApiError } from '../api/adminApi.js';
import { NotAdminError } from '../utils/session.js';
import { useAdmin } from '../context/adminContext.js';
import styles from './LoginPage.module.css';

const NOTICE_TEXT = {
  forbidden: 'الحساب المسجَّل حاليًا ليس حساب مشرف، سجّل الدخول بحساب المشرف للمتابعة',
  expired: 'انتهت جلستك، سجّل الدخول من جديد',
};

function loginErrorText(error) {
  if (error instanceof NotAdminError) {
    return 'هذا الحساب ليس حساب مشرف، ولوحة الإدارة متاحة للمشرفين فقط';
  }
  if (error instanceof ApiError) {
    if (error.status === 401) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة';
    if (error.status === 403) return 'هذا الحساب معطّل أو غير مسموح له بالدخول';
    if (error.status === 422) return 'أدخل بريدًا إلكترونيًا صالحًا وكلمة المرور';
  }
  return describeApiError(error, 'تعذّر تسجيل الدخول الآن، حاول مرة أخرى');
}

export default function LoginPage() {
  const { login, notice } = useAdmin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('أدخل البريد الإلكتروني وكلمة المرور');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (loginError) {
      if (!(loginError instanceof ApiError) && !(loginError instanceof NotAdminError)) {
        console.error('LoginPage.handleSubmit: login failed', loginError);
      }
      setError(loginErrorText(loginError));
      setSubmitting(false);
    }
  }

  const noticeText = !error && notice ? NOTICE_TEXT[notice] : '';

  return (
    <main className={styles.page}>
      <form className={styles.card} onSubmit={handleSubmit} noValidate>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            <Box size={26} strokeWidth={2} />
          </span>
          <span className={styles.brandText}>
            <span className={styles.brandName}>الفن الدمشقي</span>
            <span className={styles.brandSub}>لوحة المشرف العام</span>
          </span>
        </div>

        <h1 className={styles.title}>تسجيل الدخول</h1>

        {error ? (
          <p className={styles.alert} role="alert">{error}</p>
        ) : noticeText ? (
          <p className={styles.notice} role="status">{noticeText}</p>
        ) : null}

        <div className={styles.fields}>
          <InputField
            label="البريد الإلكتروني"
            type="email"
            name="email"
            autoComplete="username"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={submitting}
            required
          />
          <InputField
            label="كلمة المرور"
            type="password"
            name="password"
            autoComplete="current-password"
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            required
          />
        </div>

        <Button type="submit" icon={LogIn} loading={submitting} fullWidth size="lg">
          دخول
        </Button>
      </form>
    </main>
  );
}
