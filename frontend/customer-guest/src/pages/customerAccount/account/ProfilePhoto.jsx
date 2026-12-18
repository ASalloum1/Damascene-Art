// «حسابي» profile photo: three ways to change it, for the owner to choose one (?avatar=A|B|C).
// Without the parameter the page keeps its current look, a monogram with no control.
// Phase 1 is a preview only: the chosen file shows from the browser and is not saved.
import { useCallback, useId, useRef, useState } from 'react';
import { Camera, ImageUp, RefreshCw, Trash2, UserRound } from 'lucide-react';
import { useDismiss } from '../../../components/header/headerHooks.js';
import styles from './ProfilePhoto.module.css';

const ACCEPT = 'image/jpeg,image/png,image/webp';

function usePicker(photo) {
  const inputRef = useRef(null);
  const open = () => inputRef.current?.click();
  const input = (
    <input
      ref={inputRef}
      type="file"
      accept={ACCEPT}
      hidden
      onChange={(event) => {
        photo.choose(event.target.files?.[0]);
        event.target.value = '';
      }}
    />
  );
  return { open, input };
}

function Face({ photo, initials, t }) {
  if (photo.url) return <img className={styles.image} src={photo.url} alt={t.photo.alt} width={64} height={64} />;
  return <span className={styles.initials} aria-hidden="true">{initials || <UserRound size={28} />}</span>;
}

/** The current look: the monogram alone. */
export function PlainPhoto({ initials }) {
  return (
    <div className={styles.frame}>
      <span className={styles.initials} aria-hidden="true">{initials || <UserRound size={28} />}</span>
    </div>
  );
}

/** A: a camera badge on the photo's edge opens the file picker. */
export function BadgePhoto({ photo, initials, t }) {
  const picker = usePicker(photo);
  return (
    <div className={styles.badgeRoot}>
      <div className={styles.frame}><Face photo={photo} initials={initials} t={t} /></div>
      <button type="button" className={styles.badge} onClick={picker.open} aria-label={t.photo.change}>
        <Camera size={16} aria-hidden="true" />
      </button>
      {picker.input}
    </div>
  );
}

/** B: the photo, with text buttons placed under the name by the page. */
export function TextActionsPhoto({ photo, initials, t }) {
  return <div className={styles.frame}><Face photo={photo} initials={initials} t={t} /></div>;
}

export function PhotoTextActions({ photo, t }) {
  const picker = usePicker(photo);
  return (
    <div className={styles.textActions}>
      <button type="button" className={styles.textAction} onClick={picker.open}>
        <Camera size={15} aria-hidden="true" />
        {t.photo.change}
      </button>
      {photo.url ? (
        <button type="button" className={`${styles.textAction} ${styles.removeAction}`} onClick={photo.remove}>
          <Trash2 size={15} aria-hidden="true" />
          {t.photo.remove}
        </button>
      ) : null}
      {picker.input}
    </div>
  );
}

/** C: the photo is a button; it opens a small list to upload, replace or remove. */
export function MenuPhoto({ photo, initials, t }) {
  const picker = usePicker(photo);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();
  const close = useCallback((options) => {
    setOpen(false);
    if (options?.restoreFocus) buttonRef.current?.focus();
  }, []);
  useDismiss(rootRef, open, close);

  const act = (action) => {
    setOpen(false);
    action();
  };

  return (
    <div ref={rootRef} className={styles.menuRoot}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.menuTrigger}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t.photo.options}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.frame}><Face photo={photo} initials={initials} t={t} /></span>
        <span className={styles.scrim} aria-hidden="true"><Camera size={20} /></span>
      </button>
      {open ? (
        <ul id={panelId} className={styles.menuPanel}>
          <li>
            <button type="button" className={styles.menuItem} onClick={() => act(picker.open)}>
              {photo.url ? <RefreshCw size={17} aria-hidden="true" /> : <ImageUp size={17} aria-hidden="true" />}
              {photo.url ? t.photo.replace : t.photo.upload}
            </button>
          </li>
          {photo.url ? (
            <li>
              <button type="button" className={`${styles.menuItem} ${styles.removeAction}`} onClick={() => act(photo.remove)}>
                <Trash2 size={17} aria-hidden="true" />
                {t.photo.remove}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      {picker.input}
    </div>
  );
}
