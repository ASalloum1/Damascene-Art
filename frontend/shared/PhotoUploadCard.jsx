// The approved #86 single-photo upload card (PrototypePhotoUpload, commit 24c50983): preview, title, hint and the
// «اختيار صورة» action. It holds one File for the caller's existing upload API; the caller owns the preview URL.
// The prototype's zoom lightbox is not ported, so the preview is a plain thumbnail.
import { ImagePlus } from 'lucide-react';
import styles from './productIntake.module.css';

export default function PhotoUploadCard({ file, previewUrl, onChange, required = false, english = false, label, emptyTitle }) {
  const resolvedLabel = label || (english ? 'Product Photo' : 'صورة الصنف');
  const resolvedEmptyTitle = emptyTitle || (english ? 'Upload product photo' : 'ارفع صورة الصنف');
  const ready = Boolean(file && previewUrl);

  return (
    <div className={styles.upload}>
      <span className={styles.uploadPreview}>
        {ready ? <img src={previewUrl} alt={english ? `${resolvedLabel} preview` : `معاينة ${resolvedLabel}`} /> : <ImagePlus size={24} aria-hidden="true" />}
      </span>
      <span className={styles.uploadCopy}>
        <strong>{ready ? resolvedLabel : resolvedEmptyTitle}</strong>
        <small>{ready
          ? (english ? 'Photo ready for preview; replace it anytime if needed.' : 'الصورة جاهزة للمعاينة، ويمكنك استبدالها عند الحاجة.')
          : (english ? 'Choose a clear photo of the item from your device.' : 'اختر صورة واضحة للقطعة من جهازك.')}</small>
      </span>
      <label className={styles.uploadAction}>
        <span>{ready ? (english ? 'Change Photo' : 'تغيير الصورة') : (english ? 'Choose Photo' : 'اختيار صورة')}</span>
        <input aria-label={resolvedLabel} type="file" accept="image/jpeg,image/png,image/webp" required={required && !file} onChange={(event) => onChange(event.target.files?.[0] || null)} />
      </label>
    </div>
  );
}
