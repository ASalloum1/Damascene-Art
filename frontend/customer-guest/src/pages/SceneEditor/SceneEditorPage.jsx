// SceneEditorPage — customer-side AI image edit shell.
//
// Orchestrates source selection, prompt entry, generation, history, and
// the special-order handoff. Network calls live in `src/api/sceneEditor.js`;
// rendering live in `./components/*`. State machine is intentionally flat
// (no reducer) — the page has only ~7 booleans and the wiring is easier to
// audit when each is its own useState.
//
// Contract anchors (verbatim — do NOT drift):
//   - POST  /api/scene/customer-edit                     (§2.1 of integration)
//   - POST  /api/scene/customer-edit/{id}/used-in-order  (§2.2 of integration)
//   - sessionStorage keys: damascene.scene.referenceImageUrl
//                          damascene.scene.referenceImageId
//                          damascene.scene.referenceImagePrompt   (§5)
//
// Privacy hard rule (§4): scrub the response to the allowlist BEFORE we
// store it anywhere we render from. Any leaked telemetry from a
// misconfigured backend is silently discarded; in dev we surface a
// console.warn so the issue is visible without breaking the UX.

import { useCallback, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { SectionHeader } from '../../components/SectionHeader.jsx';
import { generateCustomerEdit, validateImage } from '../../api/sceneEditor.js';
import { useGenerateThrottle } from '../../utils/throttle.js';
import { API_CONFIG } from '../../config/api.config.js';
import { SourceImagePicker } from './components/SourceImagePicker.jsx';
import { PromptInput } from './components/PromptInput.jsx';
import { GenerateButton } from './components/GenerateButton.jsx';
import { ResultPanel } from './components/ResultPanel.jsx';
import { HistoryStrip } from './components/HistoryStrip.jsx';
import styles from './SceneEditor.module.css';

// Allowlist scrub — the server is supposed to strip telemetry at the
// Laravel boundary (D8); this is the defense-in-depth on the client. The
// allowlist is the contract: only these keys are allowed to reach state
// or render. Anything else (cost_usd, tokens_*, model, provider, prompt
// echo, budget_remaining, latency_ms, server-side paths, language,
// status, etc.) is dropped silently.
const ALLOWED = ['id', 'image_url'];
function scrubResult(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const scrubbed = Object.fromEntries(
    Object.entries(payload).filter(([k]) => ALLOWED.includes(k)),
  );
  if (
    import.meta.env?.DEV &&
    Object.keys(payload).length !== Object.keys(scrubbed).length
  ) {
    // eslint-disable-next-line no-console
    console.warn(
      '[SceneEditor] response contained extra keys; scrubbed for privacy:',
      Object.keys(payload).filter((k) => !ALLOWED.includes(k)),
    );
  }
  return scrubbed;
}

const HISTORY_MAX = 6;

// Friendly Arabic copy keyed by the server's `error_code`. Anything we
// don't recognize falls back to a generic message.
function describeError(err) {
  if (!err) return 'حدث خطأ غير متوقّع';
  const code = err.errorCode || err.message;
  switch (code) {
    case 'unauthenticated':
      return 'انتهت الجلسة. يرجى تسجيل الدخول من جديد.';
    case 'forbidden_actor':
      return 'هذه الميزة متاحة لحسابات العملاء فقط.';
    case 'payload_too_large':
      return 'حجم الصورة يتجاوز الحدّ الأقصى (10 ميجابايت).';
    case 'rate_limited':
      return 'كثرة المحاولات. حاول مرة أخرى بعد قليل.';
    case 'scene.busy':
      return 'الخدمة مشغولة الآن. حاول مرة أخرى بعد لحظات.';
    case 'scene.budget_exceeded':
      return 'انتهت حصّة اليوم. حاول مرة أخرى غدًا.';
    case 'validation':
      return err.message_text || 'يرجى مراجعة المدخلات.';
    default:
      return err.message_text || 'تعذّر إنشاء المشهد. حاول مجددًا.';
  }
}

export default function SceneEditorPage({ onNavigate }) {
  // ─── Source selection ─────────────────────────────────────────────────
  const [sourceType, setSourceType] = useState('upload'); // 'upload' | 'catalog'
  const [uploadFile, setUploadFile] = useState(null);
  const [catalogProductId, setCatalogProductId] = useState(null);

  // ─── Prompt + generation state ────────────────────────────────────────
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [currentResult, setCurrentResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState(null);

  const throttle = useGenerateThrottle(5);

  // Switching tabs also clears the other side's selection so source state
  // is never ambiguous when handleGenerate runs.
  const handleSourceTypeChange = useCallback((next) => {
    setSourceType(next);
    if (next === 'upload') setCatalogProductId(null);
    if (next === 'catalog') setUploadFile(null);
  }, []);

  const promptLen = prompt?.length ?? 0;
  const hasSource =
    (sourceType === 'upload' && !!uploadFile) ||
    (sourceType === 'catalog' && catalogProductId != null);
  const promptOk = promptLen >= 1 && promptLen <= 1000;

  const canGenerate =
    !generating && !throttle.isThrottled && hasSource && promptOk;

  // ─── Generate handler ─────────────────────────────────────────────────
  //
  // Catalog branch fetches the product image as a Blob first so we can
  // pass a real `image` part (the API requires the file regardless of
  // whether the source came from upload or catalog). If the asset is
  // unreachable we surface a friendly error and abort.
  const handleGenerate = useCallback(async () => {
    if (!canGenerate) return;
    setError(null);

    let imageBlob = null;
    if (sourceType === 'upload') {
      const v = validateImage(uploadFile);
      if (v) {
        setError(v);
        return;
      }
      imageBlob = uploadFile;
    } else {
      // Catalog source — pull the product image and pack it as a blob.
      try {
        const detailsUrl = `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.productDetails}`;
        const detailsRes = await fetch(detailsUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'ngrok-skip-browser-warning': 'true',
          },
          body: JSON.stringify({ product_id: catalogProductId }),
        });
        if (!detailsRes.ok) throw new Error('product_details_http_' + detailsRes.status);
        const detailsJson = await detailsRes.json();
        const imageUrl =
          detailsJson?.data?.product?.images?.[0] ||
          detailsJson?.data?.product?.image;
        if (!imageUrl) throw new Error('product_has_no_image');
        const imgRes = await fetch(imageUrl, {
          headers: { 'ngrok-skip-browser-warning': 'true' },
        });
        if (!imgRes.ok) throw new Error('product_image_http_' + imgRes.status);
        imageBlob = await imgRes.blob();
      } catch {
        setError('تعذّر تحميل صورة المنتج المختار. حاول مرة أخرى.');
        return;
      }
    }

    setGenerating(true);
    throttle.start(); // start the 5s window even if the request errors

    try {
      const raw = await generateCustomerEdit({
        image: imageBlob,
        prompt,
        sourceType,
        sourceProductId: sourceType === 'catalog' ? catalogProductId : null,
      });
      const scrubbed = scrubResult(raw);
      if (!scrubbed?.image_url) {
        throw new Error('invalid_response');
      }

      // Push the previous result into history (cap at HISTORY_MAX, drop
      // oldest). Session-only — never persisted.
      setHistory((prev) => {
        if (!currentResult) return prev;
        const next = [currentResult, ...prev];
        return next.slice(0, HISTORY_MAX);
      });
      setCurrentResult(scrubbed);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[SceneEditor] generate failed:', err);
      setError(describeError(err));
    } finally {
      setGenerating(false);
    }
  }, [
    canGenerate,
    sourceType,
    uploadFile,
    catalogProductId,
    prompt,
    currentResult,
    throttle,
  ]);

  // ─── Use for Custom Order — handoff ───────────────────────────────────
  //
  // Per integration §5, the order matters:
  //   1. Write all 3 sessionStorage keys synchronously (so CustomOrderPage
  //      sees them on its first mount).
  //   2. Fire-and-forget the used-in-order POST with `keepalive: true`
  //      and a swallowed `.catch(() => {})` — the navigation must NEVER
  //      block on this call. `keepalive: true` lets the request survive
  //      the document tear-down that immediately follows.
  //   3. Navigate to `custom`.
  const handleUseForCustomOrder = useCallback(() => {
    if (!currentResult?.image_url || currentResult?.id == null) return;

    // 1. sessionStorage — verbatim keys from §5.
    try {
      sessionStorage.setItem(
        'damascene.scene.referenceImageUrl',
        String(currentResult.image_url),
      );
      sessionStorage.setItem(
        'damascene.scene.referenceImageId',
        String(currentResult.id),
      );
      sessionStorage.setItem(
        'damascene.scene.referenceImagePrompt',
        String(prompt ?? ''),
      );
    } catch {
      // Storage quota or private-mode failure — proceed anyway; the custom
      // order page handles missing keys as "no handoff in progress".
    }

    // 2. Fire-and-forget mark-used-in-order. We use raw `fetch` (not the
    //    helper from sceneEditor.js) so we can pass `keepalive: true` —
    //    and we MUST NOT await this call.
    const token =
      (typeof window !== 'undefined' && localStorage.getItem('token')) ||
      API_CONFIG.BEARER_TOKEN;
    const headers = {
      Accept: 'application/json',
      'ngrok-skip-browser-warning': 'true',
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const url = `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.sceneCustomerEditUsedInOrder(currentResult.id)}`;
    fetch(url, {
      method: 'POST',
      headers,
      keepalive: true,
    }).catch(() => {});

    // 3. Navigate.
    onNavigate?.('custom');
  }, [currentResult, prompt, onNavigate]);

  // ─── History thumbnail click — restore as currentResult ───────────────
  //
  // We do NOT re-fetch — the image_url is already there. Per §11.2 the
  // restored item also moves the displaced currentResult into history so
  // the user can flip between two states.
  const handleRestoreHistory = useCallback(
    (item) => {
      if (!item?.image_url) return;
      setHistory((prev) => {
        const filtered = prev.filter((h) => h.id !== item.id);
        if (currentResult) return [currentResult, ...filtered].slice(0, HISTORY_MAX);
        return filtered;
      });
      setCurrentResult(item);
      setError(null);
    },
    [currentResult],
  );

  return (
    <div className={styles.page} dir="rtl">
      <div className={styles.container}>
        <header className={styles.pageHeader}>
          <button
            type="button"
            className={styles.backLink}
            onClick={() => onNavigate?.('home')}
          >
            <ArrowRight size={16} aria-hidden="true" />
            <span>العودة</span>
          </button>
        </header>

        <SectionHeader
          title="محرّر المشهد"
          subtitle="اختر صورة، صف ما تريده، ودع الذكاء الاصطناعي يحوّل قطعتك إلى مشهد فني"
        />

        <div className={styles.workArea}>
          <section className={styles.controlsColumn} aria-label="إعدادات التوليد">
            <SourceImagePicker
              sourceType={sourceType}
              onSourceTypeChange={handleSourceTypeChange}
              uploadFile={uploadFile}
              onUploadFileChange={setUploadFile}
              catalogProductId={catalogProductId}
              onCatalogProductSelect={setCatalogProductId}
              disabled={generating}
            />

            <PromptInput
              value={prompt}
              onChange={setPrompt}
              disabled={generating}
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
              throttleRemaining={throttle.remaining}
            />
          </section>

          <section className={styles.previewColumn} aria-label="المعاينة">
            <ResultPanel
              generating={generating}
              result={currentResult}
              onUseForCustomOrder={handleUseForCustomOrder}
              errorMessage={null /* errors render in the controls column */}
            />
            <HistoryStrip items={history} onRestore={handleRestoreHistory} />
          </section>
        </div>
      </div>
    </div>
  );
}
