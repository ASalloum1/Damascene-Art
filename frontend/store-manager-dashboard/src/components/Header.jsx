import styles from './Header.module.css';
import { Icon } from './SvgIcons';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import StaffHeaderControls from '../../../shared/StaffHeaderControls.jsx';

export function Header({
  pageTitle,
  pageIcon,
  onNavigate,
  onMobileMenuOpen,
  notifications = [],
  notificationCount = 0,
  notificationsLoading = false,
  notificationsError = '',
  onOpenNotifications,
  onRetryNotifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onSelectNotification,
  navigationKey = '',
}) {
  const { user } = useAuth();
  const { logout } = useStoreManager();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const isOnlineManager = user?.role === 'online-manager';
  const displayName = user?.fullName || (english ? 'Store Manager' : 'مدير المتجر');
  const roleLabel = isOnlineManager
    ? (english ? 'Online Manager' : 'مدير الأونلاين')
    : (english ? 'Branch Manager' : 'مدير الفرع');

  return (
    <header className={styles.header} role="banner">
      <button
        type="button"
        className={styles.mobileMenuBtn}
        onClick={onMobileMenuOpen}
        aria-label={english ? 'Open menu' : 'فتح القائمة'}
      >
        <Icon name="menu" size={20} />
      </button>

      <h1 className={styles.pageTitle}>
        {pageIcon ? (
          <Icon name={pageIcon} size={18} className={styles.pageTitleIcon} />
        ) : null}
        <span>{pageTitle}</span>
      </h1>

      <StaffHeaderControls
        displayName={displayName}
        roleLabel={roleLabel}
        notifications={notifications}
        notificationCount={notificationCount}
        notificationsLoading={notificationsLoading}
        notificationsError={notificationsError}
        onOpenNotifications={onOpenNotifications}
        onRetryNotifications={onRetryNotifications}
        onMarkNotificationRead={onMarkNotificationRead}
        onMarkAllNotificationsRead={onMarkAllNotificationsRead}
        onSelectNotification={onSelectNotification}
        onOpenProfile={() => onNavigate('profile')}
        onLogout={logout}
        navigationKey={navigationKey}
      />
    </header>
  );
}

export default Header;
