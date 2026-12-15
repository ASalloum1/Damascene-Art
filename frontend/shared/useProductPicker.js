import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// The form unmounts while picking. Restore focus only after its trigger remounts.
export default function useProductPicker() {
  const [picking, setPicking] = useState(false);
  const trigger = useRef(null);
  const restore = useRef(false);

  useLayoutEffect(() => {
    if (restore.current) trigger.current?.focus();
    restore.current = picking;
  }, [picking]);

  useEffect(() => {
    if (!picking) return;
    // Capture Escape before the shared modal's document listener, including on its close button.
    function back(event) {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setPicking(false);
    }
    document.addEventListener('keydown', back, true);
    return () => document.removeEventListener('keydown', back, true);
  }, [picking]);

  return { picking, trigger, openPicker: () => setPicking(true), closePicker: () => setPicking(false) };
}
