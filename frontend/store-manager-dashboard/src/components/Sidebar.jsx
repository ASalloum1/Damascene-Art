import { useEffect } from 'react';
import styles from './Sidebar.module.css';
import { Icon } from './SvgIcons';
import { menuItems } from '../data/menuData';

export function Sidebar({ activePage, onNavigate, collapsed, onToggle, mobileOpen, onMobileClose, badgeCounts = {}, prototypeItems, lang = 'ar' }) {
  const isEn = lang === 'en';
  const isDesktopCollapsed = collapsed && !mobileOpen;

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onMobileClose?.();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onMobileClose]);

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
        aria-label={isEn ? 'Sidebar' : 'القائمة الجانبية'}
      >
        {/* Logo */}
        <div className={styles.logo}>
          <div className={styles.logoMark}>
            <Icon name="box" size={25} />
          </div>
          {!collapsed || mobileOpen ? (
            <div className={styles.logoText}>
              <span className={styles.logoName}>{isEn ? 'Damascene Art' : 'الفن الدمشقي'}</span>
              <span className={styles.logoSub}>{isEn ? 'Store Manager Panel' : 'لوحة مدير المتجر'}</span>
            </div>
          ) : null}
          {mobileOpen ? (
            <button
              type="button"
              className={styles.mobileCloseBtn}
              onClick={onMobileClose}
              aria-label={isEn ? 'Close menu' : 'إغلاق القائمة'}
              title={isEn ? 'Close menu' : 'إغلاق القائمة'}
            >
              <Icon name="close" size={18} />
            </button>
          ) : null}
        </div>

        {/* Navigation */}
        <nav className={styles.nav} aria-label={isEn ? 'Main navigation' : 'القائمة الرئيسية'}>
          {(prototypeItems || menuItems).map((item) => {
            const isActive = activePage === item.id;
            const rawCount = badgeCounts ? badgeCounts[item.id] : undefined;
            const hasBadge = typeof rawCount === 'number' && rawCount > 0;
            const displayCount = hasBadge ? (rawCount > 99 ? '99+' : rawCount) : null;
            const itemAriaLabel = hasBadge
              ? `${item.label} — ${rawCount} ${isEn ? 'new' : 'جديد'}`
              : isDesktopCollapsed
                ? item.label
                : undefined;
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
                aria-label={itemAriaLabel}
                title={isDesktopCollapsed ? item.label : undefined}
              >
                <Icon name={item.icon} size={25} className={styles.navIcon} />
                {!collapsed || mobileOpen ? (
                  <span className={styles.navLabel}>{item.label}</span>
                ) : null}
                {(!collapsed || mobileOpen) && hasBadge ? (
                  <span className={styles.badge} aria-hidden="true">{displayCount}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Collapse toggle */}
        <button
          type="button"
          className={styles.toggleBtn}
          onClick={onToggle}
          aria-label={isEn ? (collapsed ? 'Expand menu' : 'Collapse menu') : (collapsed ? 'توسيع القائمة' : 'طي القائمة')}
          title={isEn ? (collapsed ? 'Expand menu' : 'Collapse menu') : (collapsed ? 'توسيع القائمة' : 'طي القائمة')}
        >
          <Icon
            name={
              isEn
                ? (collapsed ? 'chevronRight' : 'chevronLeft')
                : (collapsed ? 'chevronLeft' : 'chevronRight')
            }
            size={16}
          />
        </button>
      </aside>
    </>
  );
}

export default Sidebar;
