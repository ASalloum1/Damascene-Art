import { NAV_ITEMS, PROTOTYPE_REQUESTS_NAV_ITEM } from '../../constants/navigation.js';
import { useAttentionCount, useStaffRequestsPrototype } from '../../../../shared/specialRequestsPrototype/useRequestsPrototype.js';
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
  const brandName = english ? 'Damascene Art' : 'الفن الدمشقي';
  const subtitle = english ? 'Stores Manager' : 'لوحة مدير المتاجر';
  // PROTOTYPE ONLY (#244): variants B and C add the requests page after «طلبات الزبائن».
  const prototype = useStaffRequestsPrototype();
  const requestsBadge = useAttentionCount();
  const navItems = prototype && prototype.variant !== 'A'
    ? NAV_ITEMS.flatMap((item) => (item.id === 'orders' ? [item, { ...PROTOTYPE_REQUESTS_NAV_ITEM, prototypeBadge: requestsBadge }] : [item]))
    : NAV_ITEMS;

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
          {navItems.map((item) => {
            const Icon = item.icon;
            const label = english && item.labelEn ? item.labelEn : item.label;
            const isActive = activePage === item.id;
            const badgeCount = item.badge ? badgeCounts?.[item.badge] : item.prototypeBadge;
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
                title={label}
              >
                <Icon size={22} strokeWidth={1.8} />
                {!collapsed ? <span className={styles.navLabel}>{label}</span> : null}
                {!collapsed && badgeCount && badgeCount > 0 ? (
                  <span className={styles.badge} dir="ltr">{badgeCount}</span>
                ) : null}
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
