import { isValidElement } from 'react';
import { Loader2 } from 'lucide-react';
import styles from './Button.module.css';

export function Button({
  variant = 'primary',
  size = 'md',
  icon: Icon,
  iconPosition = 'start',
  loading = false,
  full = false,
  onClick,
  type = 'button',
  disabled = false,
  ariaLabel,
  children,
  className,
  ...rest
}) {
  const classes = [
    styles.btn,
    styles[variant],
    styles[size],
    full ? styles.full : '',
    loading ? styles.loading : '',
    className || '',
  ]
    .filter(Boolean)
    .join(' ');

  // `icon` is either a component (a function, or a forwardRef/memo object
  // such as a lucide icon) or an already-rendered element.
  const isIconComponent =
    typeof Icon === 'function' ||
    (typeof Icon === 'object' && Icon !== null && !isValidElement(Icon) && '$$typeof' in Icon);

  const iconEl = loading ? (
    <Loader2 size={16} strokeWidth={1.8} className={styles.spinner} />
  ) : Icon ? (
    isIconComponent
      ? <Icon size={16} strokeWidth={1.8} className={styles.icon} />
      : <span className={styles.icon}>{Icon}</span>
  ) : null;

  // While it loads the button does nothing, but `disabled` would also throw the keyboard focus off it.
  // Enter in a form field clicks its submit button, so this stops a second submit too.
  function ignoreClick(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <button
      type={type}
      className={classes}
      onClick={loading ? ignoreClick : onClick}
      disabled={disabled && !loading}
      aria-disabled={loading || undefined}
      aria-label={ariaLabel}
      aria-busy={loading}
      {...rest}
    >
      {iconPosition === 'start' ? iconEl : null}
      {children ? <span className={styles.label}>{children}</span> : null}
      {iconPosition === 'end' ? iconEl : null}
    </button>
  );
}

export default Button;
