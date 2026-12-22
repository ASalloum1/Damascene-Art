import { useState, useEffect, useRef } from 'react';
import { MoreVertical } from 'lucide-react';
import styles from './ActionMenu.module.css';

/**
 * ActionMenu — three-dot dropdown for table row actions
 *
 * @param {Array<{label, icon, onClick, danger?, disabled?}>} actions
 */
export default function ActionMenu({ actions = [], label = 'خيارات' }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const focusEdgeRef = useRef('first');

  const enabledItems = () => Array.from(containerRef.current?.querySelectorAll('[role="menuitem"]:not([disabled])') ?? []);

  // Focus the first (or, after ArrowUp, last) enabled item on open.
  useEffect(() => {
    if (!isOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const items = enabledItems();
      items[focusEdgeRef.current === 'last' ? items.length - 1 : 0]?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  function openMenu(edge = 'first') {
    focusEdgeRef.current = edge;
    setIsOpen(true);
  }

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e) => {
      if (!containerRef.current?.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('click', handleClick, { capture: true });
    return () => document.removeEventListener('click', handleClick, { capture: true });
  }, [isOpen]);

  // Arrow, Home, End and Escape handling (prototype commit 24c50983).
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === 'Tab') {
        setIsOpen(false);
        return;
      }
      const items = enabledItems();
      const current = items.indexOf(document.activeElement);
      const target = {
        ArrowDown: (current + 1) % items.length,
        ArrowUp: current > 0 ? current - 1 : items.length - 1,
        Home: 0,
        End: items.length - 1,
      }[e.key];
      if (target === undefined || !items.length) return;
      e.preventDefault();
      items[target]?.focus();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen]);

  return (
    <div ref={containerRef} className={styles.container}>
      <button
        ref={triggerRef}
        type="button"
        className={[styles.trigger, isOpen ? styles.triggerOpen : '']
          .filter(Boolean)
          .join(' ')}
        onClick={() => (isOpen ? setIsOpen(false) : openMenu())}
        onKeyDown={(e) => {
          if (isOpen || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
          e.preventDefault();
          openMenu(e.key === 'ArrowUp' ? 'last' : 'first');
        }}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={label}
      >
        <MoreVertical size={18} strokeWidth={1.8} />
      </button>

      {isOpen ? (
        <div className={styles.dropdown} role="menu">
          {actions.map((action, index) => {
            const Icon = action.icon;
            return (
              <button
                key={index}
                type="button"
                role="menuitem"
                disabled={action.disabled}
                style={{ '--i': index }}
                className={[
                  styles.action,
                  action.danger ? styles.actionDanger : '',
                  action.disabled ? styles.actionDisabled : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => {
                  if (!action.disabled) {
                    // The item unmounts. Let dialogs capture the persistent row trigger.
                    triggerRef.current?.focus({ preventScroll: true });
                    action.onClick?.();
                    setIsOpen(false);
                  }
                }}
              >
                {Icon ? (
                  <Icon size={14} strokeWidth={1.8} className={styles.actionIcon} />
                ) : null}
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
