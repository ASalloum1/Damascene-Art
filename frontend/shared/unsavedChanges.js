import { createContext, useContext } from 'react';

/** The app's draft guard (useDraftNavigation); null outside UnsavedChangesProvider. */
export const UnsavedChangesContext = createContext(null);

/**
 * The `data-edited-kind` of a scene in the open window that is being drawn, or is drawn and kept nowhere; null without one.
 * It is paid for.
 */
export const unkeptScene = () => document.querySelector(':is(dialog[open], [role="dialog"]) [data-edited-kind][data-edited=true]')?.dataset.editedKind ?? null;

/**
 * Asks before a form with typed text closes. An untouched form closes at once.
 *
 * Put `data-edited={edited}` on the form too, so leaving the page asks the same question. What is not typed
 * text names itself in `data-edited-kind`, and UnsavedChangesProvider has the words for it. A shared
 * Modal pauses under the question by itself; a native <dialog> only calls `requestClose` from
 * `onCancel`, after `preventDefault()`, because the question opens above it.
 *
 * @param {boolean} edited — something was typed and is not saved
 * @param {function} close — closes the form
 * @param {() => any} [holdsMore] — asked at the moment of closing whether something else in the window would be lost (`unkeptScene`)
 * @returns {{ asking: boolean, requestClose: function, closeSaved: function }} `asking` while the
 *   question is open, for a window that handles its own keys; `requestClose` for Escape, the
 *   backdrop, X and cancel; `closeSaved` after a save, when `close` also changes the address and the
 *   question would come too late.
 */
export function useUnsavedChanges(edited, close, holdsMore) {
  const guard = useContext(UnsavedChangesContext);
  return {
    asking: Boolean(guard?.confirming),
    requestClose: async () => {
      if (!(edited || holdsMore?.()) || !guard || await guard.confirmDiscard()) close();
    },
    closeSaved: () => {
      guard?.release();
      close();
    },
  };
}
