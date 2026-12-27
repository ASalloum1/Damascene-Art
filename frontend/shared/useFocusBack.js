import { useState } from 'react';

/**
 * Where the focus goes when a record's panel closes (`finalFocus` of ui/Modal.jsx): to the control that opened it. A
 * press on the row beside its button leaves the focus on the page, and ‹ › move the panel to another record: then it
 * goes to the button of the record in the list.
 *
 * @param {string|number} id — the record that is open now
 * @param {string} inList — the selector of its button in the list
 */
export default function useFocusBack(id, inList) {
  const [opened] = useState(() => ({ id, by: document.activeElement }));
  return () => (opened.id === id && opened.by?.isConnected && !opened.by.matches('body, #main-content') ? opened.by : document.querySelector(inList) ?? true);
}
