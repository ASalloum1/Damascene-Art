import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useDesk } from './deskContext.js';

export default function Drawer({ title, subtitle, headerEnd, close, children }) {
  const ref = useRef(null);
  const { t } = useDesk();

  useEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="od-dialog od-drawer"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === ref.current) close();
      }}
    >
      <header className="od-drawer-header">
        <div className="od-drawer-title">
          <strong>{title}</strong>
          {subtitle ? <small>{subtitle}</small> : null}
        </div>
        <div className="od-drawer-head-actions">
          {headerEnd}
          <button
            type="button"
            className="od-control od-dialog-close"
            aria-label={t('إغلاق', 'Close')}
            onClick={close}
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      </header>
      <div className="od-drawer-body">{children}</div>
    </dialog>
  );
}
