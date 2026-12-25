import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useLang } from '../lib/lang';
import { ToastContext, type Toast } from '../lib/toast';

const ICONS = { done: CircleCheck, info: Info, error: CircleAlert };
let last = 0;

/** The messages of every page, in one place. The list is always on the page: a screen reader announces only what is added to a region it already knows. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useLang();
  const [toasts, setToasts] = useState<(Toast & { id: number })[]>([]);
  const hush = useCallback((id: number) => setToasts((now) => now.filter((one) => one.id !== id)), []);
  const say = useCallback((toast: Toast) => {
    const id = ++last, lasts = toast.lasts ?? 5000;
    setToasts((now) => [...now.filter((one) => one.text !== toast.text), { ...toast, id }].slice(-4));
    if (lasts > 0) setTimeout(() => hush(id), lasts);
    return () => hush(id);
  }, [hush]);
  return (
    <ToastContext value={useMemo(() => ({ say }), [say])}>
      {children}
      <div className="toasts" role="region" aria-live="polite" aria-label={t('الإشعارات', 'Notifications')} popover="manual" ref={openAbove}>
        {toasts.map(({ id, text, kind = 'info' }) => {
          const Icon = ICONS[kind];
          return (
            <div key={id} className="toast" data-kind={kind} role={kind === 'error' ? 'alert' : 'status'}>
              <Icon aria-hidden /><p>{text}</p>
              <button onClick={() => hush(id)} aria-label={t('إغلاق الإشعار', 'Close')}><X aria-hidden /></button>
            </div>
          );
        })}
      </div>
    </ToastContext>
  );
}

/** As a popover the list lies above an open dialog too. */
function openAbove(list: HTMLDivElement | null) { if (list && !list.matches(':popover-open')) list.showPopover(); }
