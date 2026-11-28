import styles from './Header.module.css';
import { Icon } from './SvgIcons';
import { menuItems as defaultMenuItems } from '../data/menuData';
import { useAuth } from '../context/AuthContext.jsx';
import { toArabicNum } from '../utils/formatters.js';
import { staffSessionPreview } from '../config/index.js';
import { useStoreManager } from '../context/StoreManagerContext.jsx';

export function Header({ activePage, onNavigate, onMobileMenuOpen, notificationCount = 0, items = defaultMenuItems, showNotifications = true }) {
  const currentItem = items.find((m) => m.id === activePage);
  const { user } = useAuth();
  const { logout } = useStoreManager();
  const displayName = user && user.fullName ? user.fullName : 'مدير المتجر';
  const avatarLetter = displayName ? displayName.trim().charAt(0) : 'م';
  const bellAriaLabel = notificationCount > 0
    ? `الإشعارات — ${toArabicNum(notificationCount)} إشعارات جديدة`
    : 'الإشعارات';

  return (
    <header className={styles.header} role="banner">
      {/* Mobile menu toggle */}
      <button
        className={styles.mobileMenuBtn}
        onClick={onMobileMenuOpen}
        aria-label="فتح القائمة"
      >
        <Icon name="menu" size={20} />
      </button>

      {/* Page title */}
      <h1 className={styles.pageTitle} role="status" aria-live="polite">
        {currentItem?.icon ? (
          <Icon name={currentItem.icon} size={18} className={styles.pageTitleIcon} />
        ) : null}
        <span>{currentItem?.label}</span>
      </h1>

      {/* Actions */}
      <div className={styles.actions}>
        {staffSessionPreview ? <button className={styles.logout} onClick={logout}>تسجيل الخروج</button> : null}
        {/* Notifications bell */}
        {showNotifications ? <button
          className={styles.iconBtn}
          onClick={() => onNavigate('notifications')}
          aria-label={bellAriaLabel}
        >
          <Icon name="bell" size={18} />
          {notificationCount > 0 ? (
            <span className={styles.badge} aria-hidden="true">{toArabicNum(notificationCount)}</span>
          ) : null}
        </button> : null}

        {/* User avatar */}
        <button
          className={styles.userChip}
          onClick={() => onNavigate('profile')}
          aria-label="الملف الشخصي"
        >
          <div className={styles.avatar} aria-hidden="true">{avatarLetter}</div>
          <span className={styles.userName}>{displayName}</span>
        </button>
      </div>
    </header>
  );
}

export default Header;
