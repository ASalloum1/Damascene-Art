// SceneEditorPage — customer-side AI image edit shell.
//
// Orchestrates source selection, prompt entry, generation, «توليداتي
// السابقة» (the customer's last saved generations), and the special-order
// handoff. Network calls live in `src/api/sceneEditor.js`;
// rendering live in `./components/*`. State machine is intentionally flat
// (no reducer) — the page has only ~7 booleans and the wiring is easier to
// audit when each is its own useState.
//
// Contract anchors (verbatim — do NOT drift):
//   - POST  /api/scene/customer-edit                     (§2.1 of integration)
//   - POST  /api/scene/customer-edit/{id}/used-in-order  (§2.2 of integration)
//   - GET   /api/customers/scene/customer-edits          (docs/api.md)
//   - sessionStorage keys: damascene.scene.referenceImageUrl
//                          damascene.scene.referenceImageId
//                          damascene.scene.referenceImagePrompt   (§5)
//
// Privacy hard rule (§4): scrub the response to the allowlist BEFORE we
// store it anywhere we render from. Any leaked telemetry from a
// misconfigured backend is silently discarded; in dev we surface a
// console.warn so the issue is visible without breaking the UX.

import { lazy } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SectionHeader } from '../../components/SectionHeader.jsx';
import { SourceImagePicker } from './components/SourceImagePicker.jsx';
import { PromptInput } from './components/PromptInput.jsx';
import { GenerateButton } from './components/GenerateButton.jsx';
import { ResultPanel } from './components/ResultPanel.jsx';
import { HistoryStrip } from './components/HistoryStrip.jsx';
import { createVariantPage } from '../../prototype/createVariantPage.jsx';
import { useSceneEditor } from './useSceneEditor.js';
import styles from './SceneEditor.module.css';

// Variant A: the current page, unchanged (#252 prototype). Its state and wiring now live in
// useSceneEditor.js, shared with variants B and C.
function SceneEditorPageA({ onNavigate, onReplaceUrl, params }) {
  const {
    english,
    t,
    sourceType,
    uploadFile,
    setUploadFile,
    catalogProductId,
    setCatalogProductId,
    prompt,
    setPrompt,
    generating,
    currentResult,
    previousGenerations,
    error,
    throttleRemaining,
    canGenerate,
    handleSourceTypeChange,
    handleGenerate,
    handleUseForCustomOrder,
    handleRestoreHistory,
  } = useSceneEditor({ onNavigate, onReplaceUrl, params });

  return (
    <div className={styles.page} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <div className={styles.container}>
        <header className={styles.pageHeader}>
          <button
            type="button"
            className={styles.backLink}
            onClick={() => onNavigate?.('home')}
          >
            {english ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
            <span>{t.back}</span>
          </button>
        </header>

        <SectionHeader
          title={t.title}
          subtitle={t.subtitle}
        />

        <div className={styles.workArea}>
          <section className={styles.controlsColumn} aria-label={t.controls}>
            <SourceImagePicker
              sourceType={sourceType}
              onSourceTypeChange={handleSourceTypeChange}
              uploadFile={uploadFile}
              onUploadFileChange={setUploadFile}
              catalogProductId={catalogProductId}
              onCatalogProductSelect={setCatalogProductId}
              disabled={generating}
              t={t}
            />

            <PromptInput
              value={prompt}
              onChange={setPrompt}
              disabled={generating}
              t={t}
            />

            {error ? (
              <div className={styles.errorBanner} role="alert">
                {error}
              </div>
            ) : null}

            <GenerateButton
              onClick={handleGenerate}
              disabled={!canGenerate}
              generating={generating}
              throttleRemaining={throttleRemaining}
              t={t}
            />
          </section>

          <section className={styles.previewColumn} aria-label={t.preview}>
            <ResultPanel
              generating={generating}
              result={currentResult}
              onUseForCustomOrder={handleUseForCustomOrder}
              errorMessage={null /* errors render in the controls column */}
              t={t}
              english={english}
            />
            <HistoryStrip items={previousGenerations} onRestore={handleRestoreHistory} t={t} />
          </section>
        </div>
      </div>
    </div>
  );
}

// PROTOTYPE ONLY (#252): ?variant=A|B|C picks the design; the switcher shows in development.
const SCENE_EDITOR_STATES = ['loading', 'slow', 'empty', 'unavailable', 'limit', 'error'];
const SceneEditorVariants = createVariantPage('scene-editor', [
  { key: 'A', name: { ar: 'العمودان الحاليان', en: 'Current two columns' }, Component: SceneEditorPageA },
  { key: 'B', name: { ar: 'خطوات متتالية', en: 'Guided steps' }, Component: lazy(() => import('../prototype-252/scene-editor/SceneEditorB.jsx')) },
  { key: 'C', name: { ar: 'لوحة العمل', en: 'Canvas workspace' }, Component: lazy(() => import('../prototype-252/scene-editor/SceneEditorC.jsx')) },
], { states: SCENE_EDITOR_STATES });

export default function SceneEditorPage(props) {
  return <SceneEditorVariants {...props} />;
}
