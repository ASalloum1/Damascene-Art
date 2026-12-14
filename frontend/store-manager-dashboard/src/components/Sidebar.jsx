import styles from './Sidebar.module.css';
import { Icon } from './SvgIcons';
import { menuItems as defaultMenuItems } from '../data/menuData';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';

export function Sidebar({
  activePage,
  onNavigate,
  collapsed,
  onToggle,
  mobileOpen,
  onMobileClose,
  badgeCounts = {},
  items = defaultMenuItems,
  subtitle,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const brandName = english ? 'Damascene Art' : 'الفن الدمشقي';
  const resolvedSubtitle = subtitle || (english ? 'Branch Dashboard' : 'لوحة مدير الفرع');

  return (
    <>
      {mobileOpen ? (
        <div
          className={styles.backdrop}
          onClick={onMobileClose}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} ${mobileOpen ? styles.mobileOpen : ''}`}
        aria-label={english ? 'Sidebar' : 'القائمة الجانبية'}
      >
        <div className={styles.logo}>
          <div className={styles.logoMark}>
            <Icon name="box" size={25} />
          </div>
          {!collapsed ? (
            <div className={styles.logoText}>
              <span className={styles.logoName}>{brandName}</span>
              <span className={styles.logoSub}>{resolvedSubtitle}</span>
            </div>
          ) : null}
        </div>

        <nav className={styles.nav} aria-label={english ? 'Main navigation' : 'القائمة الرئيسية'}>
          {items.map((item) => {
            const label = english && item.labelEn ? item.labelEn : item.label;
            const isActive = activePage === item.id;
            const rawCount = badgeCounts ? badgeCounts[item.id] : undefined;
            const hasBadge = typeof rawCount === 'number' && rawCount > 0;
            const displayCount = hasBadge ? (rawCount > 99 ? '99+' : String(rawCount)) : null;
            return (
              <button
                key={item.id}
                type="button"
                className={`${styles.navItem} ${isActive ? styles.active : ''}`}
                onClick={() => {
                  onNavigate(item.id);
                  if (mobileOpen) onMobileClose();
                }}
                aria-current={isActive ? 'page' : undefined}
                aria-label={hasBadge ? `${label} (${rawCount})` : label}
                title={collapsed ? label : undefined}
              >
                <Icon name={item.icon} size={25} className={styles.navIcon} />
                {!collapsed ? (
                  <span className={styles.navLabel}>{label}</span>
                ) : null}
                {!collapsed && hasBadge ? (
                  <span className={styles.badge} aria-hidden="true"><bdi dir="ltr">{displayCount}</bdi></span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          className={styles.toggleBtn}
          onClick={onToggle}
          aria-label={collapsed
            ? (english ? 'Expand sidebar' : 'توسيع القائمة')
            : (english ? 'Collapse sidebar' : 'طي القائمة')}
          title={collapsed
            ? (english ? 'Expand sidebar' : 'توسيع القائمة')
            : (english ? 'Collapse sidebar' : 'طي القائمة')}
        >
          {collapsed ? (
            <Icon name="chevronLeft" size={16} />
          ) : (
            <Icon name="chevronRight" size={16} />
          )}
        </button>
      </aside>
    </>
  );
}

export default Sidebar;
