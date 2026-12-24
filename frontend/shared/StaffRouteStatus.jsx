import { useEffect } from 'react';
import { ShieldAlert, FileQuestion, Home } from 'lucide-react';
import { useAuthPreferences } from './authPreferencesContext.js';
import { STORE_NAME } from './storeBrand.mjs';
import './StaffRouteStatus.css';

export function StaffForbiddenPage({ homeHref, as: Main = 'main' }) {
  const { preferences: { language, theme } } = useAuthPreferences();
  useEffect(() => {
    document.title = `${language === 'en' ? 'Access Denied' : 'لا تملك صلاحية الوصول لهذه الصفحة'} | ${STORE_NAME}`;
  }, [language]);
  return (
    <Main
      className="staff-route-status-page auth-theme-surface"
      lang={language}
      dir={language === 'en' ? 'ltr' : 'rtl'}
      data-auth-theme={theme}
      data-staff-theme={theme}
    >
      <StaffRouteStatus
        status="forbidden"
        language={language}
        headingAs="h1"
        onGoHome={homeHref ? () => window.location.assign(homeHref) : null}
      />
    </Main>
  );
}

export default function StaffRouteStatus({ status = 'not-found', language = 'ar', headingAs: Heading = 'h2', onGoHome }) {
  const english = language === 'en';
  const isForbidden = status === 'forbidden';
  const code = isForbidden ? '403' : '404';
  const heading = isForbidden
    ? (english ? 'You do not have permission to view this page' : 'لا تملك صلاحية الوصول لهذه الصفحة')
    : (english ? 'Page not found' : 'الصفحة غير موجودة');
  const description = isForbidden
    ? (english
      ? 'This route is outside your role permissions. Your session remains active.'
      : 'هذا المسار خارج صلاحيات دورك الحالي، وتبقى جلستك فعّالة.')
    : (english
      ? 'The page you requested does not exist or has been moved.'
      : 'الرابط الذي طلبته غير معرّف أو لم يعد متاحاً.');
  const buttonLabel = english ? 'Return to Home' : 'العودة إلى الرئيسية';
  const Icon = isForbidden ? ShieldAlert : FileQuestion;

  return (
    <section
      className="staff-route-status"
      aria-labelledby="staff-route-status-heading"
      data-route-status={code}
    >
      <div className="staff-route-status__card">
        <div className="staff-route-status__icon" aria-hidden="true">
          <Icon size={28} strokeWidth={1.8} />
        </div>
        <span className="staff-route-status__code"><bdi dir="ltr">{code}</bdi></span>
        <Heading id="staff-route-status-heading" className="staff-route-status__title">{heading}</Heading>
        <p className="staff-route-status__description">{description}</p>
        {onGoHome ? (
          <button type="button" className="staff-route-status__cta" onClick={onGoHome}>
            <Home size={18} strokeWidth={1.8} aria-hidden="true" />
            <span>{buttonLabel}</span>
          </button>
        ) : (
          <p>{english ? 'Your dashboard is not available here.' : 'لوحة دورك غير متاحة حالياً.'}</p>
        )}
      </div>
    </section>
  );
}
