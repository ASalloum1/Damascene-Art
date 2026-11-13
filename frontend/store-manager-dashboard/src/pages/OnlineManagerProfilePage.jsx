import { useAuth } from '../context/AuthContext.jsx';
import styles from './OnlineManagerProfilePage.module.css';

export default function OnlineManagerProfilePage() {
  const { user } = useAuth();

  return (
    <section className={styles.page} aria-labelledby="profile-title">
      <h2 id="profile-title">الملف الشخصي</h2>
      <dl className={styles.details}>
        <div>
          <dt>الاسم</dt>
          <dd>{user?.fullName || '—'}</dd>
        </div>
        <div>
          <dt>البريد الإلكتروني</dt>
          <dd dir="ltr">{user?.email || '—'}</dd>
        </div>
        <div>
          <dt>المتجر</dt>
          <dd>{user?.storeName || '—'}</dd>
        </div>
        <div>
          <dt>الدور</dt>
          <dd>مدير أونلاين</dd>
        </div>
      </dl>
    </section>
  );
}
