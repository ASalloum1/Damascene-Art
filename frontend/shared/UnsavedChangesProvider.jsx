import { useCallback, useState } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import { UnsavedChangesContext } from './unsavedChanges.js';
import './UnsavedChangesProvider.css';

/**
 * Gives every form under it `useUnsavedChanges`, and draws its question once for the whole app.
 *
 * @param {object} guard — `draftGuard` from useDraftNavigation
 * @param {React.ComponentType} ConfirmModal — the app's ConfirmModal
 */
export default function UnsavedChangesProvider({ guard, ConfirmModal, children }) {
  return (
    <UnsavedChangesContext.Provider value={guard}>
      {children}
      {/* No guard here: every other dialog pauses while it asks, and the question itself must not. */}
      <UnsavedChangesContext.Provider value={null}>
        {guard.confirming ? <Question answer={guard.answer} ConfirmModal={ConfirmModal} /> : null}
      </UnsavedChangesContext.Provider>
    </UnsavedChangesContext.Provider>
  );
}

function Question({ answer, ConfirmModal }) {
  const english = useAuthPreferences().preferences.language === 'en';
  const [layer, setLayer] = useState(null);
  // A form can be a native modal <dialog>, which blocks every portal below it. Only a newer modal
  // <dialog> can hold the question above it; closing it hands the focus back to the form.
  const open = useCallback((node) => {
    node.showModal();
    setLayer(node);
    return () => node.close();
  }, []);

  return (
    <dialog ref={open} role="none" className="staff-question-layer" closedby="none" onCancel={(event) => event.preventDefault()}>
      {layer ? (
        <ConfirmModal
          isOpen
          focusCancel
          size="discard"
          title={english ? 'Unsaved changes' : 'تغييرات غير محفوظة'}
          message={english ? 'Discard your unsaved changes?' : 'لديك تغييرات غير محفوظة. هل تريد تجاهلها؟'}
          cancelLabel={english ? 'Keep editing' : 'متابعة التعديل'}
          confirmLabel={english ? 'Discard changes' : 'تجاهل التغييرات'}
          onClose={() => answer(false)}
          onConfirm={() => answer(true)}
          dialogProps={{ container: layer }}
        />
      ) : null}
    </dialog>
  );
}
