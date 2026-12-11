// PROTOTYPE ONLY (#252): the assistant panel's behaviour for variants B and C, as in the
// current drawer: Esc closes, focus moves to the message box on open and back to the
// button on close, and while the panel covers the page (`modal`) focus stays inside it
// and the page does not scroll.
import { useEffect, useRef, useState } from 'react';

const FOCUSABLE = 'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function useMediaBelow(px) {
  const query = `(max-width: ${px - 1}px)`;
  const [below, setBelow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = (event) => setBelow(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return below;
}

export function useChatPanel({ open, onClose, modal }) {
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const frame = window.requestAnimationFrame(() => panelRef.current?.querySelector('textarea')?.focus({ preventScroll: true }));
    return () => {
      window.cancelAnimationFrame(frame);
      document.getElementById('chatbot-fab')?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open || !modal) return undefined;
    const onKey = (event) => {
      if (event.key !== 'Tab') return;
      const items = [...(panelRef.current?.querySelectorAll(FOCUSABLE) ?? [])].filter((item) => item.offsetParent !== null);
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, modal]);

  return panelRef;
}
