// useSceneEditor: the scene editor's state and wiring, kept apart from SceneEditorPage.jsx
// (the #252 A′ design, ported from prototype c0410f6c): the privacy scrub, the generation
// throttle, «توليداتي السابقة» from the server and the custom-order handoff. `errorCode`,
// `uploadPreviewUrl` and `catalogProduct` let the page show the chosen photo and tell an
// unavailable service from other errors.
//
// Contract anchors (verbatim — do NOT drift):
//   - POST  /api/scene/customer-edit                     (§2.1 of integration)
//   - POST  /api/scene/customer-edit/{id}/used-in-order  (§2.2 of integration)
//   - GET   /api/customers/scene/customer-edits          (docs/api.md)
//   - sessionStorage keys: damascene.scene.referenceImageUrl
//                          damascene.scene.referenceImageId
//                          damascene.scene.referenceImagePrompt   (§5)

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { generateCustomerEdit, listRecentCustomerEdits, validateImage } from '../../api/sceneEditor.js';
import { customerKeepalive, primeCustomerCsrf } from '../../api/customerAuth.js';
import { useGenerateThrottle } from '../../utils/throttle.js';
import { API_CONFIG } from '../../config/api.config.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { describeSceneError, sceneEditorCopy } from './sceneEditorCopy.js';

// Allowlist scrub — the server is supposed to strip telemetry at the
// Laravel boundary (D8); this is the defense-in-depth on the client. The
// allowlist is the contract: only these keys are allowed to reach state
// or render. Anything else (cost_usd, tokens_*, model, provider, prompt
// echo, budget_remaining, latency_ms, server-side paths, language,
// status, etc.) is dropped silently. A saved generation also carries the
// customer's own prompt, which the special-order handoff sends on.
const GENERATION_FIELDS = ['id', 'image_url'];
const SAVED_GENERATION_FIELDS = ['id', 'image_url', 'prompt'];

// validateImage answers with the key of its message.
const IMAGE_PROBLEMS = { imageRequired: 'imageRequired', imageType: 'imageType', imageSize: 'imageSize' };

function scrubResult(payload, allowed = GENERATION_FIELDS) {
  if (!payload || typeof payload !== 'object') return null;
  const scrubbed = Object.fromEntries(
    Object.entries(payload).filter(([k]) => allowed.includes(k)),
  );
  if (
    import.meta.env?.DEV &&
    Object.keys(payload).length !== Object.keys(scrubbed).length
  ) {
    // eslint-disable-next-line no-console
    console.warn(
      '[SceneEditor] response contained extra keys; scrubbed for privacy:',
      Object.keys(payload).filter((k) => !allowed.includes(k)),
    );
  }
  return scrubbed;
}

export function useSceneEditor({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = sceneEditorCopy(english);
  // ─── Source selection ─────────────────────────────────────────────────
  // Page state, not URL state: A′ (#255) has no source tabs to link to.
  const [sourceType, setSourceType] = useState('upload'); // 'upload' | 'catalog'
  const [uploadFile, setUploadFile] = useState(null);
  const [catalogProductId, setCatalogProductId] = useState(null);
  // The chosen catalog product ({ id, name, image }), shown in the photo box.
  const [catalogProduct, setCatalogProduct] = useState(null);

  // ─── Prompt + generation state ────────────────────────────────────────
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [currentResult, setCurrentResult] = useState(null);
  const [previousGenerations, setPreviousGenerations] = useState([]);
  // Why the last generation failed: a key of sceneEditorCopy.js or the server's error. It is worded
  // when it shows, so it follows a language switch (#179).
  const [failure, setFailure] = useState(null);
  // The failed generation's code (`scene.unavailable`, `rate_limited`, ...), or null.
  const [errorCode, setErrorCode] = useState(null);
  const generationOperationRef = useRef(null);
  const previousGenerationsRequestRef = useRef(null);

  const { remaining: throttleRemaining, isThrottled, start: startThrottle } = useGenerateThrottle(5);

  useEffect(() => {
    primeCustomerCsrf().catch(() => {});
  }, []);

  useEffect(() => () => {
    const operation = generationOperationRef.current;
    generationOperationRef.current = null;
    operation?.controller.abort();
  }, []);

  // ─── «توليداتي السابقة» ──────────────────────────────────────────────
  //
  // Read from the server on open and after every generation, so a scene that
  // finished after the customer left (or refreshed) is still here. The server
  // sends at most 3 (SceneController::RECENT_CUSTOMER_EDITS). Each read
  // aborts the one before it, so a slow first read never overwrites a newer
  // list. A failed read leaves the strip as it was.
  const loadPreviousGenerations = useCallback(async () => {
    previousGenerationsRequestRef.current?.abort();
    const controller = new AbortController();
    previousGenerationsRequestRef.current = controller;
    try {
      const edits = await listRecentCustomerEdits({ signal: controller.signal });
      if (controller.signal.aborted) return;
      setPreviousGenerations(
        edits
          .map((edit) => scrubResult(edit, SAVED_GENERATION_FIELDS))
          .filter((edit) => edit?.image_url),
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('[SceneEditor] loadPreviousGenerations failed:', err);
    } finally {
      if (previousGenerationsRequestRef.current === controller) {
        previousGenerationsRequestRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    loadPreviousGenerations();
    return () => previousGenerationsRequestRef.current?.abort();
  }, [loadPreviousGenerations]);

  // Switching the source also clears the other side's selection so source
  // state is never ambiguous when handleGenerate runs.
  const handleSourceTypeChange = useCallback((next) => {
    setSourceType(next === 'catalog' ? 'catalog' : 'upload');
    if (next === 'upload') {
      setCatalogProductId(null);
      setCatalogProduct(null);
    }
    if (next === 'catalog') setUploadFile(null);
  }, []);

  const promptLen = prompt?.length ?? 0;
  const hasSource =
    (sourceType === 'upload' && !!uploadFile) ||
    (sourceType === 'catalog' && catalogProductId != null);
  const promptOk = promptLen >= 1 && promptLen <= 1000;

  const canGenerate =
    !generating && !isThrottled && hasSource && promptOk;

  // ─── Generate handler ─────────────────────────────────────────────────
  //
  // Catalog branch fetches the product image as a Blob first so we can
  // pass a real `image` part (the API requires the file regardless of
  // whether the source came from upload or catalog). If the asset is
  // unreachable we surface a friendly error and abort.
  const handleGenerate = useCallback(async () => {
    if (!canGenerate || generationOperationRef.current) return;

    let imageBlob = null;
    if (sourceType === 'upload') {
      const problem = validateImage(uploadFile, IMAGE_PROBLEMS);
      if (problem) {
        setFailure(problem);
        return;
      }
      imageBlob = uploadFile;
    }

    const operation = { controller: new AbortController() };
    generationOperationRef.current = operation;
    const { signal } = operation.controller;
    const isCurrentOperation = () => generationOperationRef.current === operation && !signal.aborted;
    let generationStarted = false;
    setFailure(null);
    setErrorCode(null);
    setGenerating(true);

    try {
      if (sourceType === 'catalog') {
        // Catalog source requires the details id before the image can be read.
        const detailsUrl = `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.productDetails}`;
        const detailsRes = await fetch(detailsUrl, {
          method: 'POST',
          signal,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'ngrok-skip-browser-warning': 'true',
          },
          body: JSON.stringify({ product_id: catalogProductId }),
        });
        if (!isCurrentOperation()) return;
        if (!detailsRes.ok) throw new Error('product_details_http_' + detailsRes.status);
        const detailsJson = await detailsRes.json();
        if (!isCurrentOperation()) return;
        // Details carry absolute APP_URL storage links; read them through this origin.
        const imageUrl = resolveImageUrl(
          detailsJson?.data?.product?.images?.[0] ||
          detailsJson?.data?.product?.image,
        );
        if (!imageUrl) throw new Error('product_has_no_image');
        const imgRes = await fetch(imageUrl, {
          signal,
          headers: { 'ngrok-skip-browser-warning': 'true' },
        });
        if (!isCurrentOperation()) return;
        if (!imgRes.ok) throw new Error('product_image_http_' + imgRes.status);
        imageBlob = await imgRes.blob();
        if (!isCurrentOperation()) return;
      }

      if (!isCurrentOperation()) return;
      startThrottle(); // Catalog preparation failures do not consume the 5s window.
      generationStarted = true;

      const raw = await generateCustomerEdit({
        image: imageBlob,
        prompt,
        sourceType,
        sourceProductId: sourceType === 'catalog' ? catalogProductId : null,
        signal,
      });
      if (!isCurrentOperation()) return;
      const scrubbed = scrubResult(raw);
      if (!scrubbed?.image_url) {
        throw new Error('invalid_response');
      }

      // The result keeps the prompt that made it, for the special-order handoff.
      setCurrentResult({ ...scrubbed, prompt });
      loadPreviousGenerations();
    } catch (err) {
      if (!isCurrentOperation()) return;
      if (sourceType === 'catalog' && !generationStarted) {
        setFailure('catalogImageFailed');
        return;
      }
      // eslint-disable-next-line no-console
      console.error('[SceneEditor] generate failed:', err);
      setFailure(err);
      setErrorCode(err?.errorCode || (err?.status === 429 ? 'rate_limited' : 'unknown'));
    } finally {
      if (generationOperationRef.current === operation) {
        generationOperationRef.current = null;
        setGenerating(false);
      }
    }
  }, [
    canGenerate,
    sourceType,
    uploadFile,
    catalogProductId,
    prompt,
    loadPreviousGenerations,
    startThrottle,
  ]);

  // ─── Use for Custom Order — handoff ───────────────────────────────────
  //
  // Per integration §5, the order matters:
  //   1. Write all 3 sessionStorage keys synchronously (so CustomOrderPage
  //      sees them on its first mount).
  //   2. Dispatch a keepalive used-in-order POST with the already-primed
  //      customer CSRF cookie. It must not bootstrap or retry during unload.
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
        String(currentResult.prompt ?? ''),
      );
    } catch {
      // Storage quota or private-mode failure — proceed anyway; the custom
      // order page handles missing keys as "no handoff in progress".
    }

    // 2. Dispatch synchronously before navigation; this path skips the
    //    bootstrap and 419-retry behavior used by ordinary customer requests.
    customerKeepalive(API_CONFIG.ENDPOINTS.sceneCustomerEditUsedInOrder(currentResult.id))?.catch(() => {});

    // 3. Navigate.
    onNavigate?.('custom');
  }, [currentResult, onNavigate]);

  // ─── Previous generation click — show it as currentResult ─────────────
  //
  // We do NOT re-fetch — the image_url is already there. The strip keeps the
  // server's order, so the customer can flip between saved generations.
  const handleRestoreHistory = useCallback((item) => {
    if (!item?.image_url) return;
    setCurrentResult(item);
    setFailure(null);
  }, []);

  const handleCatalogProductSelect = useCallback((id, product) => {
    setCatalogProductId(id);
    setCatalogProduct(id == null ? null : product ?? null);
  }, []);

  // The chosen photo as an object URL, revoked when it changes.
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState(null);
  useEffect(() => {
    if (!uploadFile) {
      setUploadPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(uploadFile);
    setUploadPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [uploadFile]);

  return {
    english,
    t,
    sourceType,
    uploadFile,
    setUploadFile,
    uploadPreviewUrl,
    catalogProductId,
    catalogProduct,
    setCatalogProductId: handleCatalogProductSelect,
    prompt,
    setPrompt,
    generating,
    currentResult,
    previousGenerations,
    error: typeof failure === 'string' ? t[failure] : failure && describeSceneError(failure, english),
    errorCode,
    throttleRemaining,
    canGenerate,
    handleSourceTypeChange,
    handleGenerate,
    handleUseForCustomOrder,
    handleRestoreHistory,
  };
}
