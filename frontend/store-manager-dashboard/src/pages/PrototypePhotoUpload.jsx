import { useState } from 'react';
import { ImagePlus, Maximize2 } from 'lucide-react';
import styles from './ProductIntakeCardsPrototype.module.css';
import PrototypeImageLightbox from './PrototypeImageLightbox.jsx';

export default function PrototypePhotoUpload({ image, onChange, required = false, lang = 'ar', label, emptyTitle }) {
  const isEn = lang === 'en';
  const resolvedLabel = label || (isEn ? 'Product Photo' : 'صورة الصنف');
  const resolvedEmptyTitle = emptyTitle || (isEn ? 'Upload product photo' : 'ارفع صورة الصنف');
  const [previewOpen,setPreviewOpen]=useState(false);

  function readFile(event) {
    const file=event.target.files?.[0];
    if(file){const reader=new FileReader();reader.onload=()=>onChange(reader.result);reader.readAsDataURL(file);}
  }

  return <>
    <div className={`${styles.upload} ${image ? styles.uploadReady : ''}`}>
      {image ? <button type="button" className={styles.uploadPreview} onClick={()=>setPreviewOpen(true)} aria-label={isEn ? `Zoom ${resolvedLabel}` : `تكبير ${resolvedLabel}`} title={isEn ? 'View full-size photo' : 'عرض الصورة بالحجم الكامل'}>
        <img src={image} alt=""/>
        <span className={styles.uploadZoom}><Maximize2 size={14} aria-hidden="true"/></span>
      </button> : <span className={`${styles.uploadPreview} ${styles.uploadPlaceholder}`}>
        <ImagePlus size={24} aria-hidden="true"/>
      </span>}
      <span className={styles.uploadCopy}>
        <strong>{image ? resolvedLabel : resolvedEmptyTitle}</strong>
        <small>{image
          ? (isEn ? 'Photo ready for preview; replace it anytime if needed.' : 'الصورة جاهزة للمعاينة، ويمكنك استبدالها عند الحاجة.')
          : (isEn ? 'Choose a clear photo of the item from your device.' : 'اختر صورة واضحة للقطعة من جهازك.')}</small>
      </span>
      <label className={styles.uploadAction}>
        <span>{image ? (isEn ? 'Change Photo' : 'تغيير الصورة') : (isEn ? 'Choose Photo' : 'اختيار صورة')}</span>
        <input aria-label={resolvedLabel} type="file" accept="image/*" required={required && !image} onChange={readFile}/>
      </label>
    </div>
    {previewOpen && image && <PrototypeImageLightbox lang={lang} src={image} alt={resolvedLabel} title={isEn ? `Zoomed preview: ${resolvedLabel}` : `معاينة مكبّرة: ${resolvedLabel}`} onClose={()=>setPreviewOpen(false)}/>}
  </>;
}
