import { Loader2 } from 'lucide-react';
import c from './controls.module.css';
import styles from './Button.module.css';

const LOOKS = { primary: c.primary, success: c.primary, outline: c.outline, ghost: c.ghost, danger: c.danger };
const SIZES = { sm: c.sm, md: '', lg: c.lg };

// While it loads the button does nothing, but `disabled` would also throw the keyboard focus off it.
// Enter in a form field clicks its submit button, so this stops a second submit too.
function ignoreClick(event) {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Button of the staff apps.
 *
 * @param {'primary'|'outline'|'danger'|'ghost'|'success'} variant — `primary` once in a part of a screen; `success`
 *   is the same full button, for an answer that says yes
 * @param {'sm'|'md'|'lg'} [size='md']
 * @param {React.ComponentType} [icon] — lucide icon component
 * @param {'start'|'end'} [iconPosition='start']
 * @param {boolean} [loading=false] — shows a spinner, ignores clicks and keeps the keyboard focus
 */
export default function Button({
  variant = 'primary',
  size = 'md',
  icon: Icon,
  iconPosition = 'start',
  loading = false,
  disabled = false,
  fullWidth = false,
  type = 'button',
  onClick,
  children,
  className,
  ...rest
}) {
  const glyph = loading
    ? <Loader2 size={16} strokeWidth={1.75} className={styles.spinner} aria-hidden="true" />
    : Icon ? <Icon size={16} strokeWidth={1.75} aria-hidden="true" /> : null;
  return (
    <button
      type={type}
      className={[LOOKS[variant], SIZES[size], fullWidth ? styles.fullWidth : '', loading ? styles.loading : '', className].filter(Boolean).join(' ')}
      onClick={loading ? ignoreClick : onClick}
      disabled={disabled && !loading}
      aria-disabled={loading || undefined}
      aria-busy={loading}
      {...rest}
    >
      {iconPosition === 'start' ? glyph : null}
      {children ? <span className={styles.label}>{children}</span> : null}
      {iconPosition === 'end' ? glyph : null}
    </button>
  );
}
