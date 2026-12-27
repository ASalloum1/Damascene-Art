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
        {guard.confirming ? <Question kind={guard.kind} answer={guard.answer} ConfirmModal={ConfirmModal} /> : null}
      </UnsavedChangesContext.Provider>
    </UnsavedChangesContext.Provider>
  );
}

// title, message, stay, leave: for typed text, and for what a form names in `data-edited-kind`.
const WORDS = {
  text: [
    ['تغييرات غير محفوظة', 'لديك تغييرات غير محفوظة. هل تريد تجاهلها؟', 'متابعة التعديل', 'تجاهل التغييرات'],
    ['Unsaved changes', 'Discard your unsaved changes?', 'Keep editing', 'Discard changes'],
  ],
  generating: [
    ['المشهد لم يكتمل بعد', 'إن غادرت الآن ضاعت النتيجة، والتوليد محسوب على المتجر.', 'انتظار المشهد', 'المغادرة'],
    ['The scene is not ready yet', 'If you leave now the result is lost, and the generation still costs the store.', 'Wait for the scene', 'Leave'],
  ],
  picture: [
    ['المشهد غير محفوظ', 'لم تحفظ المشهد ولم تنزّله. إن تركته ضاع، والتوليد محسوب على المتجر.', 'العودة إلى المشهد', 'ترك المشهد'],
    ['The scene is not saved', 'You have neither saved nor downloaded it. If you let it go it is lost, and the generation still costs the store.', 'Back to the scene', 'Let it go'],
  ],
};

function Question({ kind, answer, ConfirmModal }) {
  const english = useAuthPreferences().preferences.language === 'en';
  const [title, message, stay, leave] = (WORDS[kind] ?? WORDS.text)[english ? 1 : 0];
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
          title={title}
          message={message}
          cancelLabel={stay}
          confirmLabel={leave}
          onClose={() => answer(false)}
          onConfirm={() => answer(true)}
          dialogProps={{ container: layer }}
        />
      ) : null}
    </dialog>
  );
}
