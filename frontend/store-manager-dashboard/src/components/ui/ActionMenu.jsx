import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { MoreVertical } from 'lucide-react';
import { createPortal } from 'react-dom';
import styles from './ActionMenu.module.css';

const VIEWPORT_MARGIN = 12;

/**
 * ActionMenu — three-dot dropdown for table row actions
 *
 * @param {Array<{label, icon, onClick, danger?, disabled?}>} actions
 * @param {'ar'|'en'} [lang]
 */
export default function ActionMenu({ actions = [], lang }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const focusEdgeRef = useRef('first');
  const [position, setPosition] = useState({});

  const resolvedLang = lang || (typeof document !== 'undefined' ? document.documentElement.lang : 'ar');
  const triggerLabel = resolvedLang === 'en' ? 'Actions' : 'خيارات';

  const computePosition = useCallback((triggerEl, menuEl) => {
    if (!triggerEl) return {};
    const rect = triggerEl.getBoundingClientRect();
    const isRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    const menuWidth = menuEl?.offsetWidth || 180;
    const menuHeight = menuEl?.offsetHeight || Math.max(48, actions.length * 40 + 16);

    const rawLeft = isRtl ? rect.left : rect.right - menuWidth;
    const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - menuWidth - VIEWPORT_MARGIN);
    const left = Math.min(Math.max(VIEWPORT_MARGIN, rawLeft), maxLeft);

    const fitsBelow = rect.bottom + 6 + menuHeight <= window.innerHeight - VIEWPORT_MARGIN;
    const fitsAbove = rect.top - 6 - menuHeight >= VIEWPORT_MARGIN;
    const rawTop = fitsBelow
      ? rect.bottom + 6
      : fitsAbove
        ? rect.top - menuHeight - 6
        : window.innerHeight - menuHeight - VIEWPORT_MARGIN;
    const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - menuHeight - VIEWPORT_MARGIN);
    const top = Math.min(Math.max(VIEWPORT_MARGIN, rawTop), maxTop);

    return {
      position: 'fixed',
      insetInlineEnd: 'auto',
      insetInlineStart: 'auto',
      right: 'auto',
      left,
      top,
    };
  }, [actions.length]);

  function getEnabledItems() {
    if (!menuRef.current) return [];
    return Array.from(menuRef.current.querySelectorAll('[role="menuitem"]:not([disabled])'));
  }

  function openMenu(edge = 'first') {
    focusEdgeRef.current = edge;
    setPosition(computePosition(triggerRef.current, menuRef.current));
    setIsOpen(true);
  }

  // Refine portal coordinates once mounted with real menu dimensions (handles RTL & LTR cleanly)
  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current || !menuRef.current) return;
    setPosition(computePosition(triggerRef.current, menuRef.current));
  }, [isOpen, computePosition, resolvedLang]);

  // Focus first (or last on ArrowUp) enabled menuitem on open
  useEffect(() => {
    if (!isOpen) return;
    const frameId = window.requestAnimationFrame(() => {
      const enabled = getEnabledItems();
      if (!enabled.length) return;
      const target = focusEdgeRef.current === 'last' ? enabled[enabled.length - 1] : enabled[0];
      target?.focus();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [isOpen]);

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e) => {
      if (!containerRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('click', handleClick, { capture: true });
    return () => document.removeEventListener('click', handleClick, { capture: true });
  }, [isOpen]);

  // Keyboard roving navigation + Escape focus restore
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

      const enabled = getEnabledItems();
      if (!enabled.length) return;
      const currentIndex = enabled.indexOf(document.activeElement);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % enabled.length : 0;
        enabled[nextIndex]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIndex = currentIndex >= 0 ? (currentIndex - 1 + enabled.length) % enabled.length : enabled.length - 1;
        enabled[prevIndex]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        enabled[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        enabled[enabled.length - 1]?.focus();
      }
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
        onClick={() => {
          if (isOpen) setIsOpen(false);
          else openMenu('first');
        }}
        onKeyDown={(e) => {
          if (!isOpen && e.key === 'ArrowDown') {
            e.preventDefault();
            openMenu('first');
          } else if (!isOpen && e.key === 'ArrowUp') {
            e.preventDefault();
            openMenu('last');
          }
        }}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={triggerLabel}
      >
        <MoreVertical size={18} strokeWidth={1.8} aria-hidden="true" />
      </button>

      {isOpen ? createPortal(
        <div ref={menuRef} className={styles.dropdown} role="menu" style={position}>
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
                    action.onClick?.();
                    setIsOpen(false);
                  }
                }}
              >
                {Icon ? (
                  <Icon size={14} strokeWidth={1.8} className={styles.actionIcon} aria-hidden="true" />
                ) : null}
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>, document.body
      ) : null}
    </div>
  );
}
