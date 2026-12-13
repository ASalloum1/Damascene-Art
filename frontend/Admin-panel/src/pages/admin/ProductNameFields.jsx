// #264 (ADR 0038): a card's Arabic name, which staff must write, and its optional English
// name, each with the owner's naming rule of 13 Dec 2026 as a hint. Without an English
// name the site translates the Arabic one on the queue. Self-contained so a re-ported
// product form can take it as it is.

import { useId } from 'react';
import styles from './ProductNameFields.module.css';

/** The English name's limit, as the server's ProductNameTranslator::MAX_LENGTH. */
const ENGLISH_NAME_MAX = 70;

export default function ProductNameFields({ english, name, nameEn, onName, onNameEn, disabled = false }) {
  const id = useId();

  return (
    <>
      <div className={styles.field}>
        <label htmlFor={`${id}-name`}>{english ? 'Product name' : 'اسم الصنف'}</label>
        <input id={`${id}-name`} required maxLength={255} value={name} onChange={onName} disabled={disabled} aria-describedby={`${id}-name-hint`} />
        <p id={`${id}-name-hint`} className={styles.hint}>
          {english
            ? 'The product type, then its material, then what sets it apart, in 3 to 7 words. Example: '
            : 'نوع المنتج ثم المادة ثم السمة المميزة، من 3 إلى 7 كلمات. مثال: '}
          <bdi dir="rtl">صينية نحاس محفورة، دائرية 40 سم</bdi>
        </p>
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-name-en`}>{english ? 'English name (optional)' : 'الاسم بالإنجليزية (اختياري)'}</label>
        <input id={`${id}-name-en`} dir="ltr" lang="en" maxLength={ENGLISH_NAME_MAX} value={nameEn} onChange={onNameEn} disabled={disabled} aria-describedby={`${id}-name-en-hint`} />
        <p id={`${id}-name-en-hint`} className={styles.hint}>
          {english
            ? 'Leave it empty and the site translates the Arabic name. Example: '
            : 'إن تركته فارغاً، يترجم الموقع الاسم العربي تلقائياً. مثال: '}
          <bdi dir="ltr">Engraved Copper Tray, Round, 40 cm</bdi>
        </p>
      </div>
    </>
  );
}
