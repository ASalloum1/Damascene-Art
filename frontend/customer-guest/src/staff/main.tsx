// The staff's sign-in page, /staff/login. It is the form of the staff panels, in their design, so it is a document of
// its own: nothing of the customers' design reaches it, and customers never download it.
import '@shared/fonts/tajawal.js';
import './staff.css';
import { AuthPreferencesProvider } from '@shared/AuthPreferences.jsx';
import { useAuthPreferences } from '@shared/authPreferencesContext.js';
import { clearLegacyBrowserCredentials } from '@shared/legacyBrowserCredentials.mjs';
import StaffLoginForm from '@shared/StaffLoginForm.jsx';
import { X } from 'lucide-react';
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

clearLegacyBrowserCredentials();
// A server that sends every address to index.html leads here by the file's own name (pages/StaffLogin.tsx).
if (location.pathname !== '/staff/login') history.replaceState(null, '', `/staff/login${location.search}${location.hash}`);

type Notice = { message: string; type?: string; lang?: string; duration?: number; dismissLabel?: string };

function StaffLogin() {
  const { preferences } = useAuthPreferences() as { preferences: { language: 'ar' | 'en' } };
  const english = preferences.language === 'en';
  const [notice, setNotice] = useState<Notice | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { document.title = `${english ? 'Staff sign in' : 'دخول المدراء'} | ${english ? 'Staff Portal' : 'بوابة المدراء'}: Damascene Art`; }, [english]);
  const notify = useCallback((next: Notice) => {
    clearTimeout(timer.current);
    setNotice(next);
    if (next.duration !== 0) timer.current = setTimeout(() => setNotice(null), next.duration ?? 4000);
  }, []);
  return (<>
    <main>
      <StaffLoginForm standaloneRole={undefined} notify={notify} />
    </main>
    <div role="region" aria-live="polite" aria-label={english ? 'Notifications' : 'الإشعارات'}>
      {notice && <div className="staff-notice" role={notice.type === 'error' || notice.type === 'warning' ? 'alert' : 'status'}><p>{notice.message}</p><button onClick={() => setNotice(null)} aria-label={notice.dismissLabel ?? (english ? 'Close' : 'إغلاق الإشعار')}><X size={20} aria-hidden /></button></div>}
    </div>
  </>);
}

createRoot(document.getElementById('root')!).render(<StrictMode><AuthPreferencesProvider scope="staff"><StaffLogin /></AuthPreferencesProvider></StrictMode>);
