import { Gem } from 'lucide-react';
import { Button } from '../components/Button.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import styles from './NotFoundPage.module.css';

export function NotFoundPage({ onNavigate }) {
  return (
    <div className={styles.container}>
      <p className={styles.code} aria-hidden="true">٤٠٤</p>
      <EmptyState
        icon={Gem}
        title="لم نعثر على هذا الأثر"
        description="يبدو أن هذه الصفحة قد توارت خلف أروقة دمشق القديمة، أو أنها قصة لم تُحكَ بعد في سجلاتنا."
      />
      <div className={styles.actions}>
        <Button variant="primary" onClick={() => onNavigate?.('home')}>
          العودة للرئيسية
        </Button>
        <Button variant="outline" onClick={() => onNavigate?.('shop')}>
          تصفّح المتجر
        </Button>
      </div>
    </div>
  );
}

export default NotFoundPage;
