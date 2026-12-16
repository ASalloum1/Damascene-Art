// Online Manager & Store Manager «توليد المشهد التسويقي»:
// - Online Manager renders the shared #280 MarketingSceneWorkspace (same page as Admin, ?variant=A|B|C).
// - Store Manager keeps its branch RequestMarketingScenePage unchanged.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Sparkles,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  fetchSceneThemes,
  generateMarketingScene,
  saveMarketingScene,
} from '../api/sceneMarketingApi.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import ThemeStrip from '../components/scene/ThemeStrip.jsx';
import * as productImagesApi from '../api/productImagesApi.js';
import SceneStage from '../../../shared/SceneStage.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { marketingSceneCopy, sceneErrorMessage } from '../../../shared/marketingSceneCopy.mjs';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import MarketingSceneWorkspace from '../../../shared/marketingScene/MarketingSceneWorkspace.jsx';
import '../../../shared/approvedRestockTheme.css';
import styles from '../../../shared/MarketingScenePage.module.css';

const SCENE_API = {
  fetchSceneThemes,
  generateMarketingScene,
  saveMarketingScene,
};

function DirectMarketingScenePage({ navigationOptions, onFilterChange }) {
  const { showToast } = useToast();
  const productsResource = useStoreResource('products');

  return (
    <MarketingSceneWorkspace
      navigationOptions={navigationOptions}
      onFilterChange={onFilterChange}
      products={productsResource.data?.products ?? []}
      productsLoading={productsResource.isLoading}
      productsError={Boolean(productsResource.error)}
      onRetryProducts={productsResource.refresh}
      api={SCENE_API}
      listProductImages={productImagesApi.list}
      resolveImageUrl={resolveImageUrl}
      notify={showToast}
    />
  );
}

function RequestMarketingScenePage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = marketingSceneCopy(english);
  const { request } = useStoreManager();
  const requestsResource = useStoreResource('productRequests');
  const requests = requestsResource.data?.requests ?? [];
  const attachableRequests = requests.filter((item) => item.status === 'pending' && item.proposal?.image);
  const [requestId, setRequestId] = useState('');
  const [themes, setThemes] = useState([]);
  const [themesLoading, setThemesLoading] = useState(true);
  const [themesError, setThemesError] = useState(false);
  const [selectedThemeId, setSelectedThemeId] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const selectionVersionRef = useRef(0);
  const generateOperationRef = useRef(0);
  const selectedRequest = attachableRequests.find((item) => String(item.id) === requestId);
  const scene = selectedRequest?.proposal?.marketing_scene;
  const sourceImage = resolveImageUrl(selectedRequest?.proposal?.image);
  const selectedPreview = previewUrl || resolveImageUrl(scene?.preview_url || scene?.image_url);

  const loadThemes = useCallback((signal) => {
    setThemesLoading(true);
    setThemesError(false);
    fetchSceneThemes({ signal })
      .then((data) => {
        if (!signal?.aborted) setThemes(Array.isArray(data.themes) ? data.themes : []);
      })
      .catch((loadError) => {
        if (!signal?.aborted && loadError?.name !== 'AbortError') setThemesError(true);
      })
      .finally(() => {
        if (!signal?.aborted) setThemesLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadThemes(controller.signal);
    return () => {
      selectionVersionRef.current += 1;
      generateOperationRef.current += 1;
      controller.abort();
    };
  }, [loadThemes]);

  async function generateForRequest() {
    if (!selectedRequest || !selectedThemeId || submitting) return;
    const selectionVersion = selectionVersionRef.current;
    const operation = ++generateOperationRef.current;
    const selectedRequestId = selectedRequest.id;
    const ownsGeneration = () => (
      selectionVersionRef.current === selectionVersion
      && generateOperationRef.current === operation
    );
    setSubmitting(true);
    setError('');
    try {
      const result = await request('generateProductRequestScene', selectedRequestId, { theme_id: selectedThemeId });
      if (ownsGeneration()) {
        setPreviewUrl(result.request.proposal.marketing_scene.preview_url);
      }
      requestsResource.refresh();
    } catch (generationError) {
      if (ownsGeneration()) {
        console.error('RequestMarketingScenePage.generateForRequest: generation failed', {
          requestId: selectedRequestId,
          status: generationError?.status,
        });
        const status = generationError?.status;
        setError(status === 422
          ? t.requestNeedsImageError
          : status === 429 || status === 503
            ? sceneErrorMessage({ status }, 'generate', english)
            : t.requestGenerateFailed);
      }
    } finally {
      if (ownsGeneration()) setSubmitting(false);
    }
  }

  function selectRequest(value) {
    selectionVersionRef.current += 1;
    generateOperationRef.current += 1;
    setRequestId(value);
    setPreviewUrl('');
    setSelectedThemeId(null);
    setError('');
    setSubmitting(false);
  }

  const missingStep = !selectedRequest ? t.needRequest : !sourceImage ? t.requestNeedsImage : !selectedThemeId ? t.needTheme : '';

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-approved-theme="">
      <header className={styles.header}>
        <h1 className={styles.title}>{t.requestTitle}</h1>
        <p className={styles.sub}>{t.requestSub}</p>
      </header>

      <div className={styles.studio}>
        <div className={styles.setup}>
          <section className={styles.step}>
            <div className={styles.stepHeader}><span className={styles.stepNumber}>1</span><h2 className={styles.stepTitle}>{t.stepRequest}</h2></div>
            <label className={styles.requestSelectLabel} htmlFor="marketing-scene-request">{t.requestLabel}</label>
            <select id="marketing-scene-request" className={styles.requestSelect} value={requestId} onChange={(event) => selectRequest(event.target.value)}>
              <option value="">{t.requestPlaceholder}</option>
              {attachableRequests.map((item) => <option key={item.id} value={item.id}>{item.number} · {item.proposal?.name || item.product?.name || t.requestFallbackName}</option>)}
            </select>
            {requestsResource.error ? <p className={styles.errorBanner} role="alert">{t.requestsError}</p> : null}
            {requestsResource.isLoading ? <p role="status" className={styles.note}>{t.requestsLoading}</p> : null}
            {!requestsResource.isLoading && attachableRequests.length === 0 ? <p className={styles.note}>{t.noRequests}</p> : null}
            {sourceImage ? <p className={styles.note}>{t.requestSourceNote}</p> : null}
            {selectedRequest && !sourceImage ? <p className={styles.note}>{t.requestNeedsImage}</p> : null}
          </section>

          <section className={styles.step}>
            <div className={styles.stepHeader}><span className={styles.stepNumber}>2</span><h2 className={styles.stepTitle}>{t.stepRequestTheme}</h2></div>
            <ThemeStrip themes={themes} loading={themesLoading} error={themesError ? t.themesError : ''} selectedThemeId={selectedThemeId} onSelect={setSelectedThemeId} english={english} onRetry={() => loadThemes(new AbortController().signal)} />
          </section>

          <div className={styles.dock}>
            {error ? <div className={styles.errorBanner} role="alert"><AlertCircle size={16} aria-hidden="true" /><span>{error}</span></div> : null}
            <button type="button" className={styles.primaryButton} disabled={!selectedRequest || !selectedThemeId || submitting} onClick={generateForRequest} aria-busy={submitting}>
              {submitting ? <><Loader2 size={16} className={styles.spinIcon} aria-hidden="true" />{t.generating}</> : <><Sparkles size={16} aria-hidden="true" />{t.requestGenerate}</>}
            </button>
            <p className={styles.dockHint}>{submitting || !missingStep ? t.durationHint : missingStep}</p>
          </div>
        </div>

        <div className={styles.stageColumn}>
          <SceneStage
            title={t.previewTitle}
            ariaLabel={t.requestPreviewLabel}
            source={sourceImage ? { src: sourceImage, alt: t.requestSourceAlt, caption: t.stageSourcePrimary } : null}
            scene={selectedPreview ? { src: selectedPreview, alt: t.requestPreviewAlt, caption: t.stageSceneAttached } : null}
            loading={submitting}
            english={english}
            copy={{
              sourceLabel: t.stageSourceLabel,
              sceneLabel: t.stageSceneLabel,
              sourceEmpty: t.stageSourceEmpty,
              sceneEmpty: t.previewEmpty,
              loading: t.previewLoading,
              zoomSource: t.zoomSource,
              zoomScene: t.zoomScene,
            }}
          >
            {selectedPreview ? <p className={styles.note}>{t.requestAttached}</p> : null}
          </SceneStage>
        </div>
      </div>
    </div>
  );
}

export default function MarketingScenePage(props) {
  const { user } = useAuth();

  return user?.role === 'store-manager'
    ? <RequestMarketingScenePage />
    : <DirectMarketingScenePage {...props} />;
}
