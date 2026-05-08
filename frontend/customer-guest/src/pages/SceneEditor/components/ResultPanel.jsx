// ResultPanel — rendered preview of the most recent scene generation.
//
// Two CTAs (per SCENE_GENERATION_BUILD_SPEC.md §11.2):
//   1. تنزيل (Download) — fetches the image as a blob, triggers a synthetic
//      <a download> click. Using a blob (instead of just an `href` with
//      `download`) sidesteps the cross-origin "download attribute is
//      ignored" behavior that browsers apply when the asset host differs
//      from the page host (e.g. ngrok-free.dev vs localhost dev).
//   2. استخدم للطلب الخاص (Use for Custom Order) — the integration §5
//      handoff. The actual side-effect (sessionStorage write +
//      mark-used-in-order POST + navigate) lives on the page, since it
//      needs router access. We just call the prop.
//
// Loading and empty states render here too — keeps the surrounding page
// state machine readable.

import { Download, ArrowLeft, Loader2, ImageIcon } from 'lucide-react';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import styles from '../SceneEditor.module.css';

/**
 * Trigger a browser download for the given URL. Falls back to opening the
 * image in a new tab if the fetch fails (e.g. CORS on the asset host).
 */
async function downloadAsBlob(url, filename) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('http_' + res.status);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Defer revoke so the click navigation has time to take effect.
    setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
  } catch {
    // Fallback — open in a new tab so the user still gets the image.
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function ResultPanel({
  generating = false,
  result, // { id, image_url } or null
  onUseForCustomOrder,
  errorMessage,
}) {
  if (generating) {
    return (
      <div className={`${styles.resultPanel} ${styles.resultPanelLoading}`}>
        <Loader2 size={36} className={styles.spinIcon} aria-hidden="true" />
        <p className={styles.resultLoadingText}>جاري إنشاء المشهد…</p>
        <p className={styles.resultLoadingSub}>قد يستغرق ذلك من 5 إلى 15 ثانية</p>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className={`${styles.resultPanel} ${styles.resultPanelError}`}>
        <p className={styles.resultErrorTitle}>تعذّر إنشاء المشهد</p>
        <p className={styles.resultErrorBody}>{errorMessage}</p>
      </div>
    );
  }

  if (!result?.image_url) {
    return (
      <div className={`${styles.resultPanel} ${styles.resultPanelEmpty}`}>
        <ImageIcon size={48} className={styles.resultEmptyIcon} aria-hidden="true" />
        <p className={styles.resultEmptyText}>اختر صورة، اكتب وصفًا، ثم اضغط "توليد المشهد"</p>
      </div>
    );
  }

  const resolved = resolveImageUrl(result.image_url) || result.image_url;
  const filename = `damascene-scene-${result.id ?? 'output'}.png`;

  const handleDownload = () => {
    downloadAsBlob(resolved, filename);
  };

  return (
    <div className={styles.resultPanel}>
      <div className={styles.resultImageWrap}>
        <img
          src={resolved}
          alt="المشهد المُولَّد"
          className={styles.resultImage}
        />
      </div>
      <div className={styles.resultActions}>
        <button
          type="button"
          className={styles.resultActionSecondary}
          onClick={handleDownload}
        >
          <Download size={16} aria-hidden="true" />
          <span>تنزيل</span>
        </button>
        <button
          type="button"
          className={styles.resultActionPrimary}
          onClick={onUseForCustomOrder}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>استخدم للطلب الخاص</span>
        </button>
      </div>
    </div>
  );
}

export default ResultPanel;
