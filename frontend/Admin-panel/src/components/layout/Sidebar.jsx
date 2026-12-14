import { useId } from 'react';
import { NAV_ITEMS } from '../../constants/navigation.js';
import styles from './Sidebar.module.css';
import { ChevronRight, ChevronLeft, Box } from 'lucide-react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';

export default function Sidebar({
  collapsed,
  onToggle,
  mobileOpen = false,
  onMobileClose,
  activePage,
  onNavigate,
  badgeCounts,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const idPrefix = useId();
  const brandName = english ? 'Damascene Art' : 'الفن الدمشقي';
  const subtitle = english ? 'Stores Manager' : 'لوحة مدير المتاجر';

  return (
    <>
      {mobileOpen ? (
        <div
          className={styles.backdrop}
          onClick={onMobileClose}
          aria-hidden="true"
        />
      ) : null}

      <nav
        className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} ${mobileOpen ? styles.mobileOpen : ''}`}
        aria-label={english ? 'Main navigation' : 'القائمة الرئيسية'}
      >
        <div className={styles.logo}>
          <div className={styles.logoMark}>
            <Box size={27} strokeWidth={2} />
          </div>
          {!collapsed ? (
            <div className={styles.logoText}>
              <span className={styles.logoName}>{brandName}</span>
              <span className={styles.logoSub}>{subtitle}</span>
            </div>
          ) : null}
        </div>

        <div className={styles.nav}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const label = english && item.labelEn ? item.labelEn : item.label;
            const isActive = activePage === item.id;
            const badgeCount = item.badge ? badgeCounts?.[item.badge] : undefined;
            const showBadge = !collapsed && badgeCount > 0;
            // What the number counts, for the tooltip and screen readers; the name stays the label.
            const badgeHint = showBadge && item.badgeHint ? `${english && item.badgeHintEn ? item.badgeHintEn : item.badgeHint}: ${badgeCount}` : undefined;
            const badgeHintId = badgeHint ? `${idPrefix}-${item.id}-badge` : undefined;
            return (
              <button
                key={item.id}
                type="button"
                className={`${styles.navItem} ${isActive ? styles.active : ''}`}
                onClick={() => {
                  onNavigate(item.id);
                  if (mobileOpen && onMobileClose) onMobileClose();
                }}
                aria-current={isActive ? 'page' : undefined}
                aria-label={label}
                aria-describedby={badgeHintId}
                title={label}
              >
                <Icon size={22} strokeWidth={1.8} />
                {!collapsed ? <span className={styles.navLabel}>{label}</span> : null}
                {showBadge ? (
                  <span className={styles.badge} title={badgeHint}><bdi dir="ltr">{badgeCount}</bdi></span>
                ) : null}
                {badgeHint ? <span id={badgeHintId} className="visually-hidden">{badgeHint}</span> : null}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={styles.toggle}
          onClick={onToggle}
          aria-label={collapsed
            ? (english ? 'Expand sidebar' : 'توسيع القائمة')
            : (english ? 'Collapse sidebar' : 'طي القائمة')}
          title={collapsed
            ? (english ? 'Expand sidebar' : 'توسيع القائمة')
            : (english ? 'Collapse sidebar' : 'طي القائمة')}
        >
          {collapsed
            ? <ChevronLeft size={22} strokeWidth={1.8} />
            : <ChevronRight size={22} strokeWidth={1.8} />}
        </button>
      </nav>
    </>
  );
}
