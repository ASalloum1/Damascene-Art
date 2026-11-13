import styles from './Sidebar.module.css';
import { Icon } from './SvgIcons';
import { menuItems as defaultMenuItems } from '../data/menuData';

export function Sidebar({ activePage, onNavigate, collapsed, onToggle, mobileOpen, onMobileClose, badgeCounts = {}, items = defaultMenuItems, subtitle = 'لوحة مدير المتجر' }) {
  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen ? (
        <div
          className={styles.backdrop}
          onClick={onMobileClose}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} ${mobileOpen ? styles.mobileOpen : ''}`}
        aria-label="القائمة الجانبية"
      >
        {/* Logo */}
        <div className={styles.logo}>
          <div className={styles.logoMark}>
            <Icon name="box" size={25} />
          </div>
          {!collapsed ? (
            <div className={styles.logoText}>
              <span className={styles.logoName}>الفن الدمشقي</span>
              <span className={styles.logoSub}>{subtitle}</span>
            </div>
          ) : null}
        </div>

        {/* Navigation */}
        <nav className={styles.nav} aria-label="القائمة الرئيسية">
          {items.map((item) => {
            const isActive = activePage === item.id;
            const rawCount = badgeCounts ? badgeCounts[item.id] : undefined;
            const hasBadge = typeof rawCount === 'number' && rawCount > 0;
            const displayCount = hasBadge ? (rawCount > 99 ? '99+' : rawCount) : null;
            return (
              <button
                key={item.id}
                className={`${styles.navItem} ${isActive ? styles.active : ''}`}
                onClick={() => {
                  onNavigate(item.id);
                  if (mobileOpen) onMobileClose();
                }}
                aria-current={isActive ? 'page' : undefined}
                aria-label={hasBadge ? `${item.label} — ${rawCount} جديد` : undefined}
                title={collapsed ? item.label : undefined}
              >
                <Icon name={item.icon} size={25} className={styles.navIcon} />
                {!collapsed ? (
                  <span className={styles.navLabel}>{item.label}</span>
                ) : null}
                {!collapsed && hasBadge ? (
                  <span className={styles.badge} aria-hidden="true">{displayCount}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Collapse toggle */}
        <button
          className={styles.toggleBtn}
          onClick={onToggle}
          aria-label={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
          title={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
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
