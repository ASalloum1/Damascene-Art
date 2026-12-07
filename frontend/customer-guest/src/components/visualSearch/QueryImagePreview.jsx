import { useRef, useState } from 'react';
import { X, Camera, Loader2, ImageIcon } from 'lucide-react';
import { Button } from '../Button.jsx';
import { DEFAULT_VISUAL_SEARCH_COPY } from './visualSearchCopy.js';
import styles from './QueryImagePreview.module.css';

export function QueryImagePreview({
  previewUrl,
  isSearching,
  onFileSelected,
  onReset,
  copy = DEFAULT_VISUAL_SEARCH_COPY,
}) {
  const fileInputRef = useRef(null);
  // Remember which URL failed to load rather than a plain flag, so picking
  // a new file (a new previewUrl) clears the broken state on its own.
  const [brokenUrl, setBrokenUrl] = useState(null);
  const imageBroken = previewUrl != null && previewUrl === brokenUrl;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) onFileSelected(file);
    e.target.value = '';
  };

  const openFilePicker = () => fileInputRef.current?.click();

  return (
    <section
      className={styles.container}
      aria-busy={isSearching || undefined}
      aria-label={copy.previewRegion}
    >
      <div className={styles.imageWrap}>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onReset}
          aria-label={copy.removeImage}
        >
          <X size={18} aria-hidden="true" />
        </button>

        {previewUrl && !imageBroken ? (
          <img
            src={previewUrl}
            alt={copy.previewAlt}
            className={styles.image}
            decoding="async"
            draggable={false}
            onError={() => setBrokenUrl(previewUrl)}
          />
        ) : (
          <div className={styles.imageFallback} aria-hidden="true">
            <ImageIcon size={48} />
          </div>
        )}

        {isSearching ? (
          <div className={styles.busyOverlay} aria-hidden="true">
            <Loader2 size={20} className={styles.spinner} />
          </div>
        ) : null}
      </div>

      <div className={styles.buttonRow}>
        <Button
          variant="primary"
          size="md"
          full
          icon={<Camera size={18} aria-hidden="true" />}
          onClick={openFilePicker}
        >
          {copy.searchAnother}
        </Button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className={styles.hiddenInput}
        onChange={handleFileChange}
        tabIndex={-1}
        aria-hidden="true"
      />
    </section>
  );
}

export default QueryImagePreview;
