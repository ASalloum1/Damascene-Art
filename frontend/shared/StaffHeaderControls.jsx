import TruncatedValue from './TruncatedValue.jsx';
import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, ChevronDown, LogOut, UserCircle } from 'lucide-react';
import { useAuthPreferences } from './authPreferencesContext.js';
import './StaffHeaderControls.css';

export default function StaffHeaderControls({
  displayName,
  roleLabel,
  notifications = [],
  notificationCount = 0,
  notificationsLoading = false,
  notificationsError = '',
  onOpenNotifications,
  onRetryNotifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onSelectNotification,
  onOpenProfile,
  onLogout,
  navigationKey = '',
}) {
  const { preferences, setPreference } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [openPanel, setOpenPanel] = useState(null); // null | 'notifications' | 'account'
  // #243: what the open popover reports: 'mark-all' | 'unavailable' | 'logout' failed.
  const [notice, setNotice] = useState(null);
  const [signingOut, setSigningOut] = useState(false);
  const rootRef = useRef(null);

  // Close popovers automatically whenever the page/route changes (including popstate). Adjusted
  // during render rather than in an effect, so the old panel never paints on the new page (React
  // docs, useState "Storing information from previous renders": React re-renders right away,
  // before the children render; https://react.dev/reference/react/useState).
  const [shownNavigationKey, setShownNavigationKey] = useState(navigationKey);
  if (navigationKey !== shownNavigationKey) {
    setShownNavigationKey(navigationKey);
    setOpenPanel(null);
    setNotice(null);
  }

  useEffect(() => {
    if (!openPanel) return undefined;
    function handlePointerDown(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpenPanel(null);
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !(event.target instanceof HTMLOptionElement)) {
        setOpenPanel(null);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPanel]);

  const avatarLetter = (displayName || (english ? 'S' : 'م')).trim().charAt(0);
  const unreadLabel = notificationCount > 0
    ? (english
      ? `Notifications (${notificationCount} unread)`
      : `الإشعارات (${notificationCount} غير مقروءة)`)
    : (english ? 'Notifications' : 'الإشعارات');
  const displayCount = notificationCount > 99 ? '99+' : String(notificationCount);

  const noticeText = {
    'mark-all': english ? 'Could not mark the notifications as read. Try again.' : 'تعذّر تعليم الإشعارات كمقروءة، أعد المحاولة.',
    unavailable: english ? 'This notification cannot be opened: its page is not available.' : 'تعذّر فتح هذا الإشعار: صفحته غير متاحة.',
    logout: english ? 'Could not sign out. Try again.' : 'تعذّر تسجيل الخروج، أعد المحاولة.',
  }[notice] ?? '';

  function toggleNotifications() {
    const next = openPanel === 'notifications' ? null : 'notifications';
    setOpenPanel(next);
    setNotice(null);
    if (next === 'notifications') {
      onOpenNotifications?.();
    }
  }

  function toggleAccountMenu() {
    setOpenPanel((current) => (current === 'account' ? null : 'account'));
    setNotice(null);
  }

  // The owners answer `false` when the request failed; anything else counts as done.
  // A failure that lands after the popover closed opens it again to say so.
  async function markAllRead() {
    setNotice(null);
    if ((await onMarkAllNotificationsRead()) === false) {
      setOpenPanel('notifications');
      setNotice('mark-all');
    }
  }

  function openNotification(notification) {
    if (!notification.read && onMarkNotificationRead) {
      onMarkNotificationRead(notification.id);
    }
    // A link the app cannot route keeps the panel open and says so.
    if (onSelectNotification?.(notification) === false) {
      setNotice('unavailable');
      return;
    }
    setOpenPanel(null);
  }

  // The menu stays open while signing out: a refused sign-out is reported in it.
  async function signOut() {
    setNotice(null);
    setSigningOut(true);
    if ((await onLogout?.()) === false) {
      setSigningOut(false);
      setOpenPanel('account');
      setNotice('logout');
    }
  }

  return (
    <div className="staff-header-controls" ref={rootRef}>
      {/* Notifications bell + popover */}
      <div className="staff-header-controls__anchor">
        <button
          type="button"
          className="staff-header-controls__bell"
          onClick={toggleNotifications}
          aria-label={unreadLabel}
          aria-expanded={openPanel === 'notifications'}
          aria-haspopup="dialog"
        >
          <Bell size={19} strokeWidth={1.8} aria-hidden="true" />
          {notificationCount > 0 ? (
            <span className="staff-header-controls__badge" aria-hidden="true">
              <bdi dir="ltr">{displayCount}</bdi>
            </span>
          ) : null}
        </button>

        {openPanel === 'notifications' ? (
          <div
            className="staff-header-controls__popover staff-header-controls__popover--notifications"
            role="dialog"
            aria-label={english ? 'Notifications panel' : 'لوحة الإشعارات'}
          >
            <div className="staff-header-controls__popoverHeader">
              <h2 className="staff-header-controls__popoverTitle">
                {english ? 'Notifications' : 'الإشعارات'}
                {notificationCount > 0 ? (
                  <span className="staff-header-controls__countPill">
                    <bdi dir="ltr">{notificationCount}</bdi>
                  </span>
                ) : null}
              </h2>
              {notificationCount > 0 && onMarkAllNotificationsRead ? (
                <button
                  type="button"
                  className="staff-header-controls__linkBtn"
                  onClick={markAllRead}
                >
                  <CheckCheck size={14} aria-hidden="true" />
                  <span>{english ? 'Mark all read' : 'قراءة الكل'}</span>
                </button>
              ) : null}
            </div>

            {notice === 'mark-all' || notice === 'unavailable' ? (
              <p className="staff-header-controls__errorText staff-header-controls__notice" role="alert">{noticeText}</p>
            ) : null}

            <div className="staff-header-controls__notifList">
              {notificationsLoading && notifications.length === 0 ? (
                <p className="staff-header-controls__empty" role="status">
                  {english ? 'Loading notifications...' : 'جارٍ تحميل الإشعارات...'}
                </p>
              ) : notificationsError ? (
                <div className="staff-header-controls__errorBox" role="alert">
                  <p className="staff-header-controls__errorText">
                    {notificationsError}
                  </p>
                  {onRetryNotifications ? (
                    <button
                      type="button"
                      className="staff-header-controls__retryBtn"
                      onClick={() => onRetryNotifications()}
                    >
                      {english ? 'Try again' : 'إعادة المحاولة'}
                    </button>
                  ) : null}
                </div>
              ) : notifications.length === 0 ? (
                <p className="staff-header-controls__empty">
                  {english ? 'No notifications right now.' : 'لا توجد إشعارات حالياً.'}
                </p>
              ) : (
                // Every notification is listed; the list scrolls (#243).
                notifications.map((notification) => {
                  const bodyText = notification.description || notification.message || notification.body || '';
                  return (
                    <button
                      key={notification.id}
                      type="button"
                      className={`staff-header-controls__notifItem ${notification.read ? '' : 'is-unread'}`}
                      onClick={() => openNotification(notification)}
                    >
                      <span className="staff-header-controls__notifTitle">
                        {notification.title ? <bdi>{notification.title}</bdi> : (english ? 'Notification' : 'إشعار')}
                      </span>
                      {bodyText ? (
                        <span className="staff-header-controls__notifBody">
                          <bdi>{bodyText}</bdi>
                        </span>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Account menu button + dropdown */}
      <div className="staff-header-controls__anchor">
        <button
          type="button"
          className="staff-header-controls__accountBtn"
          onClick={toggleAccountMenu}
          aria-label={english ? 'Account menu' : 'قائمة الحساب'}
          aria-expanded={openPanel === 'account'}
          aria-haspopup="menu"
        >
          <span className="staff-header-controls__avatar" aria-hidden="true">{avatarLetter}</span>
          <span className="staff-header-controls__userMeta">
            <span className="staff-header-controls__userName"><TruncatedValue>{displayName}</TruncatedValue></span>
            {roleLabel ? <span className="staff-header-controls__roleLabel">{roleLabel}</span> : null}
          </span>
          <ChevronDown size={15} strokeWidth={1.8} className="staff-header-controls__chevron" aria-hidden="true" />
        </button>

        {openPanel === 'account' ? (
          <div
            className="staff-header-controls__popover staff-header-controls__popover--account"
            role="menu"
            aria-label={english ? 'Account menu' : 'قائمة الحساب'}
          >
            <button
              type="button"
              role="menuitem"
              className="staff-header-controls__menuItem"
              onClick={() => {
                setOpenPanel(null);
                onOpenProfile?.();
              }}
            >
              <UserCircle size={17} strokeWidth={1.8} aria-hidden="true" />
              <span>{english ? 'Profile' : 'الملف الشخصي'}</span>
            </button>

            <div className="staff-header-controls__divider" role="separator" />

            <div className="staff-header-controls__prefs">
              <label className="staff-header-controls__prefField">
                <span>{english ? 'Language' : 'اللغة'}</span>
                <select
                  aria-label={english ? 'Language' : 'اللغة'}
                  value={preferences.language}
                  onChange={(event) => setPreference('language', event.target.value)}
                >
                  <option value="ar">العربية</option>
                  <option value="en">English</option>
                </select>
              </label>

              <label className="staff-header-controls__prefField">
                <span>{english ? 'Appearance' : 'المظهر'}</span>
                <select
                  aria-label={english ? 'Appearance' : 'المظهر'}
                  value={preferences.theme}
                  onChange={(event) => setPreference('theme', event.target.value)}
                >
                  <option value="system">{english ? 'System' : 'النظام'}</option>
                  <option value="light">{english ? 'Light' : 'فاتح'}</option>
                  <option value="dark">{english ? 'Dark' : 'داكن'}</option>
                </select>
              </label>
            </div>

            <div className="staff-header-controls__divider" role="separator" />

            <button
              type="button"
              role="menuitem"
              className="staff-header-controls__menuItem staff-header-controls__menuItem--danger"
              disabled={signingOut}
              aria-busy={signingOut || undefined}
              onClick={signOut}
            >
              <LogOut size={17} strokeWidth={1.8} aria-hidden="true" />
              <span>{english ? 'Sign out' : 'تسجيل الخروج'}</span>
            </button>
            {notice === 'logout' ? (
              <p className="staff-header-controls__errorText staff-header-controls__notice" role="alert">{noticeText}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
