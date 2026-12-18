// «حسابي» profile photo (#253): the owner's pick, the photo opens a small menu (variant C) and a
// camera badge on its edge (variant A) shows that it can change. One button holds both, so the
// keyboard reaches the menu once; the menu follows the WAI-ARIA menu button pattern.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Camera, ImageUp, LoaderCircle, RefreshCw, Trash2, UserRound } from 'lucide-react';
import { useDismiss } from '../../../components/header/headerHooks.js';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import styles from './ProfilePhoto.module.css';

function focusItem(menu, which) {
  const items = [...(menu?.querySelectorAll('[role="menuitem"]') ?? [])];
  if (items.length === 0) return;
  const current = items.indexOf(document.activeElement);
  const index = which === 'first' ? 0
    : which === 'last' ? items.length - 1
      : (current + (which === 'next' ? 1 : -1) + items.length) % items.length;
  items[index].focus();
}

const MENU_KEYS = { ArrowDown: 'next', ArrowUp: 'previous', Home: 'first', End: 'last' };

/** `disabled` until the profile and its photo limits load; `busy` while a photo is saved. */
export function ProfilePhoto({ url, initials, t, busy, disabled, accept, onPick, onRemove }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const inputRef = useRef(null);
  const focusOnOpen = useRef('first');
  const menuId = useId();
  // A photo that fails to load falls back to the monogram.
  const [brokenUrl, setBrokenUrl] = useState(null);
  const shownUrl = url !== brokenUrl ? url : null;

  const close = useCallback((options) => {
    setOpen(false);
    if (options?.restoreFocus) buttonRef.current?.focus();
  }, []);
  useDismiss(rootRef, open, close);

  useEffect(() => {
    if (open) focusItem(menuRef.current, focusOnOpen.current);
  }, [open]);

  const inactive = busy || disabled;
  const openMenu = (which) => {
    if (inactive) return;
    focusOnOpen.current = which;
    setOpen(true);
  };

  const onButtonKeyDown = (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    openMenu(event.key === 'ArrowDown' ? 'first' : 'last');
  };

  const onMenuKeyDown = (event) => {
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    const which = MENU_KEYS[event.key];
    if (!which) return;
    event.preventDefault();
    focusItem(menuRef.current, which);
  };

  // The file chooser opens in the same click, as browsers require; focus waits on the button.
  const choose = () => {
    close({ restoreFocus: true });
    inputRef.current?.click();
  };

  const remove = () => {
    close({ restoreFocus: true });
    onRemove();
  };

  return (
    <div ref={rootRef} className={styles.root} data-profile-photo="">
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        aria-label={t.photo.change}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-disabled={inactive || undefined}
        onClick={() => (open ? setOpen(false) : openMenu('first'))}
        onKeyDown={onButtonKeyDown}
      >
        <span className={styles.frame}>
          {shownUrl ? (
            <img className={styles.image} src={resolveImageUrl(shownUrl)} alt="" width={64} height={64} onError={() => setBrokenUrl(shownUrl)} />
          ) : (
            <span className={styles.initials} aria-hidden="true">{initials || <UserRound size={28} />}</span>
          )}
        </span>
        <span className={styles.badge} aria-hidden="true">
          {busy ? <LoaderCircle size={16} className={styles.spinner} /> : <Camera size={16} />}
        </span>
      </button>
      <span className={styles.srOnly} role="status">{busy ? t.photo.uploading : ''}</span>
      {open ? (
        <div ref={menuRef} id={menuId} role="menu" aria-label={t.photo.options} className={styles.menuPanel} onKeyDown={onMenuKeyDown}>
          <button type="button" role="menuitem" tabIndex={-1} className={styles.menuItem} onClick={choose}>
            {url ? <RefreshCw size={17} aria-hidden="true" /> : <ImageUp size={17} aria-hidden="true" />}
            {url ? t.photo.replace : t.photo.upload}
          </button>
          {url ? (
            <button type="button" role="menuitem" tabIndex={-1} className={`${styles.menuItem} ${styles.removeItem}`} onClick={remove}>
              <Trash2 size={17} aria-hidden="true" />
              {t.photo.remove}
            </button>
          ) : null}
        </div>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        hidden
        onChange={(event) => {
          onPick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </div>
  );
}
