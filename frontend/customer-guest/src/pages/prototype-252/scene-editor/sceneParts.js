// PROTOTYPE ONLY (#252): helpers the scene editor variants B and C share.
import { sceneDownloadName } from '../../SceneEditor/sceneEditorCopy.js';

/** As ResultPanel.jsx (variant A): download through a blob, else open the image. */
export async function downloadScene(url, id) {
  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) throw new Error(`http_${response.status}`);
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = sceneDownloadName(id, url, blob.type);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

/** 'unavailable' | 'limit' | 'error' for a failed generation's code. */
export function errorTone(code) {
  if (code === 'scene.unavailable' || code === 'scene.busy') return 'unavailable';
  if (code === 'rate_limited' || code === 'scene.budget_exceeded') return 'limit';
  return 'error';
}
