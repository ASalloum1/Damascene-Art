// The result image's «تنزيل» (#252 A′).
import { sceneDownloadName } from './sceneEditorCopy.js';

/** Downloads through a blob (the asset host may differ from the page's), else opens the image. */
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
