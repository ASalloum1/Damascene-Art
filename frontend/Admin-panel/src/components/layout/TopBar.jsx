import { Menu } from 'lucide-react';
import styles from './TopBar.module.css';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import StaffHeaderControls from '../../../../shared/StaffHeaderControls.jsx';

export default function TopBar({
  title,
  notifications = [],
  notificationCount = 0,
  notificationsLoading = false,
  notificationsError = '',
  adminName,
  onOpenNotifications,
  onRetryNotifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onSelectNotification,
  onProfileClick,
  onLogout,
  onMobileMenuOpen,
  navigationKey = '',
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';

  return (
    <header className={styles.topbar} role="banner">
      <button
        type="button"
        className={styles.mobileMenuBtn}
        onClick={onMobileMenuOpen}
        aria-label={english ? 'Open menu' : 'فتح القائمة'}
      >
        <Menu size={20} strokeWidth={1.8} aria-hidden="true" />
      </button>

      <h1 className={styles.title}>{title}</h1>

      <StaffHeaderControls
        displayName={adminName || (english ? 'Stores Manager' : 'مدير المتاجر')}
        roleLabel={english ? 'Stores Manager' : 'مدير المتاجر'}
        notifications={notifications}
        notificationCount={notificationCount}
        notificationsLoading={notificationsLoading}
        notificationsError={notificationsError}
        onOpenNotifications={onOpenNotifications}
        onRetryNotifications={onRetryNotifications}
        onMarkNotificationRead={onMarkNotificationRead}
        onMarkAllNotificationsRead={onMarkAllNotificationsRead}
        onSelectNotification={onSelectNotification}
        onOpenProfile={onProfileClick}
        onLogout={onLogout}
        navigationKey={navigationKey}
      />
    </header>
  );
}
