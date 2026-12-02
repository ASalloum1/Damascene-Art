import { ShieldAlert, FileQuestion, Home } from 'lucide-react';
import './StaffRouteStatus.css';

export default function StaffRouteStatus({ status = 'not-found', language = 'ar', onGoHome }) {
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
        <span className="staff-route-status__code" dir="ltr">{code}</span>
        <h1 id="staff-route-status-heading" className="staff-route-status__title">{heading}</h1>
        <p className="staff-route-status__description">{description}</p>
        <button
          type="button"
          className="staff-route-status__cta"
          onClick={onGoHome}
        >
          <Home size={18} strokeWidth={1.8} aria-hidden="true" />
          <span>{buttonLabel}</span>
        </button>
      </div>
    </section>
  );
}
