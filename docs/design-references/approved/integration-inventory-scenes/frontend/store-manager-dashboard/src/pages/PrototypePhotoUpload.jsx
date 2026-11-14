import { useState } from 'react';
import { ImagePlus, Maximize2 } from 'lucide-react';
import styles from './ProductIntakeCardsPrototype.module.css';
import PrototypeImageLightbox from './PrototypeImageLightbox.jsx';

export default function PrototypePhotoUpload({ image, onChange, required = false, label = 'صورة الصنف', emptyTitle = 'ارفع صورة الصنف' }) {
  const [previewOpen,setPreviewOpen]=useState(false);

  function readFile(event) {
    const file=event.target.files?.[0];
    if(file){const reader=new FileReader();reader.onload=()=>onChange(reader.result);reader.readAsDataURL(file);}
  }

  return <>
    <div className={`${styles.upload} ${image ? styles.uploadReady : ''}`}>
      {image ? <button type="button" className={styles.uploadPreview} onClick={()=>setPreviewOpen(true)} aria-label={`تكبير ${label}`} title="عرض الصورة بالحجم الكامل">
        <img src={image} alt=""/>
        <span className={styles.uploadZoom}><Maximize2 size={14} aria-hidden="true"/></span>
      </button> : <span className={`${styles.uploadPreview} ${styles.uploadPlaceholder}`}>
        <ImagePlus size={24} aria-hidden="true"/>
      </span>}
      <span className={styles.uploadCopy}>
        <strong>{image ? label : emptyTitle}</strong>
        <small>{image ? 'الصورة جاهزة للمعاينة، ويمكنك استبدالها عند الحاجة.' : 'اختر صورة واضحة للقطعة من جهازك.'}</small>
      </span>
      <label className={styles.uploadAction}>
        <span>{image ? 'تغيير الصورة' : 'اختيار صورة'}</span>
        <input aria-label={label} type="file" accept="image/*" required={required && !image} onChange={readFile}/>
      </label>
    </div>
    {previewOpen && image && <PrototypeImageLightbox src={image} alt={label} title={`معاينة مكبّرة: ${label}`} onClose={()=>setPreviewOpen(false)}/>}
  </>;
}
