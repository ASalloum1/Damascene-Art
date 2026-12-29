import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useLang } from '../lib/lang';

type Props = {
  title: ReactNode; onClose: () => void; children: ReactNode;
  /** While something is being sent, neither Escape nor a press outside closes it. */
  busy?: boolean; wide?: boolean;
};

/** A dialog over the page. Put it on the page to open it and take it away to close it: the browser gives the focus back to where it was. */
export function Dialog({ title, onClose, children, busy = false, wide = false }: Props) {
  const { t } = useLang();
  const box = useRef<HTMLDialogElement>(null);
  const name = useId();
  useEffect(() => {
    const dialog = box.current, opener = document.activeElement;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => { dialog.close(); if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  const leave = () => { if (!busy) onClose(); };
  return (
    <dialog ref={box} className="dialog" data-wide={wide || undefined} aria-labelledby={name} onCancel={(event) => { if (event.target !== box.current) return; event.preventDefault(); leave(); }}
      onMouseDown={(event) => { if (event.target !== box.current) return; event.preventDefault(); leave(); } /* Not at the first touch, which would go on to the page; and the page may not take the focus with it. */}>
      <div className="dialog-in">
        <header><h2 id={name}>{title}</h2><button type="button" className="icon close-x" onClick={leave} disabled={busy} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button></header>
        {children}
      </div>
    </dialog>
  );
}

type AskProps = { title: ReactNode; children?: ReactNode; yes: string; busyText?: string; onYes: () => void; onClose: () => void; busy?: boolean; error?: string | null };
/** Asks before something that cannot be taken back. */
export function Ask({ title, children, yes, busyText, onYes, onClose, busy = false, error }: AskProps) {
  const { t } = useLang();
  return (
    <Dialog title={title} onClose={onClose} busy={busy}>
      {children && <div className="dialog-words">{children}</div>}
      {error && <p className="trouble" role="alert">{error}</p>}
      <div className="dialog-do"><button type="button" className="solid" onClick={onYes} disabled={busy}>{busy ? busyText ?? yes : yes}</button><button type="button" className="quiet" onClick={onClose} disabled={busy}>{t('إلغاء', 'Cancel')}</button></div>
    </Dialog>
  );
}
