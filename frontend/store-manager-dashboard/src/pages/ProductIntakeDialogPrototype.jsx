// Approved Variant A intake creation dialog with multi-image manager (#98) + Marketing Scene + optional shared QR preview.
import { useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, QrCode } from 'lucide-react';
import Modal from '../components/ui/Modal.jsx';
import ProductMultiImagesPrototype from './ProductMultiImagesPrototype.jsx';
import QrCodeSvg from './QrCodeSvg.jsx';
import MarketingSceneDraftPrototype from './MarketingSceneDraftPrototype.jsx';
import {
  MAX_PRODUCT_IMAGES,
  mergeSceneIntoImages,
  primaryImageOf,
} from './productMultiImagesPrototypeData.js';
import { displayDetails, displayMoney, displayName, displaySite, qrCodeFor } from './qrLabelPrototypeUtils.jsx';
import styles from './ProductIntakeCardsPrototype.module.css';
import qrStyles from './QrPosLabelsPrototype.module.css';
import vaseScene from '../assets/marketing-vase-scene-prototype.png';

export default function ProductIntakeDialogPrototype({
  open,
  setOpen,
  draft,
  setDraft,
  selected,
  role,
  submit,
  lang = 'ar',
}) {
  const isEn = lang === 'en';
  const [imageError, setImageError] = useState('');
  const [sceneNotice, setSceneNotice] = useState('');

  const location = role === 'branch' ? displaySite('الميدان', lang) : role === 'online' ? displaySite('الأونلاين', lang) : displaySite(draft.location, lang);
  const change = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const qrEnabled = Boolean(draft.enableQr);
  const previewCode = qrCodeFor(draft.kind === 'existing' && selected ? selected.id : 'DA-601');
  const draftImages = Array.isArray(draft.images) ? draft.images : [];
  const primaryDraftImg = draftImages.find((img) => img.isPrimary) || draftImages[0] || null;
  const resolvedSourceId = draftImages.some((img) => img.id === draft.sceneSourceId)
    ? draft.sceneSourceId
    : (primaryDraftImg?.id || null);

  const submitLabel = role === 'branch'
    ? (isEn ? 'Submit Add Request' : 'إرسال طلب الإضافة')
    : (isEn ? 'Add & Approve Now' : 'إضافة واعتماد مباشرة');

  const footerNote = role === 'branch'
    ? (isEn ? 'Pending review; stock updates after approval' : 'طلب للمراجعة، الرصيد يتغيّر بعد الاعتماد')
    : (isEn ? 'Direct addition to selected location' : 'إضافة مباشرة إلى الموقع المحدّد');

  function handleImagesChange(nextImages) {
    if (nextImages.length > 0 && imageError) setImageError('');
    setDraft((current) => {
      const hadScene = Boolean(current.sceneImage);
      const oldSourceId = current.sceneSourceId;
      const sourceStillExists = !oldSourceId || nextImages.some((img) => img.id === oldSourceId);
      const nextPrimary = nextImages.find((img) => img.isPrimary) || nextImages[0] || null;
      const shouldClearScene = hadScene && oldSourceId && !sourceStillExists;
      const fullAfterAdd = nextImages.length >= MAX_PRODUCT_IMAGES && current.includeMarketingScene;

      if (shouldClearScene) {
        setSceneNotice(
          isEn
            ? 'Marketing scene draft cleared because its source photo was removed.'
            : 'تم تصفير مسودة المشهد التسويقي لأن صورة المصدر حُذفت.'
        );
      }

      return {
        ...current,
        images: nextImages,
        image: nextPrimary?.url || '',
        sceneSourceId: sourceStillExists ? (oldSourceId || nextPrimary?.id || null) : (nextPrimary?.id || null),
        ...(shouldClearScene ? { sceneImage: '', includeMarketingScene: false } : {}),
        ...(fullAfterAdd ? { includeMarketingScene: false } : {}),
      };
    });
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (draft.kind === 'new' && draftImages.length === 0) {
      setImageError(
        isEn
          ? 'Please upload at least 1 product photo before submitting.'
          : 'يرجى رفع صورة واحدة على الأقل للمنتج قبل الحفظ.'
      );
      return;
    }
    setImageError('');
    submit(event);
  }

  return (
    <Modal
      isOpen={open}
      onClose={() => { setImageError(''); setSceneNotice(''); setOpen(false); }}
      title={draft.kind === 'new' ? (isEn ? 'Add New Product' : 'إضافة صنف جديد') : (isEn ? 'Add Batch to Existing Product' : 'إضافة دفعة لصنف موجود')}
      size="lg"
      footer={(
        <div className={styles.formFooter}>
          <span>{footerNote}</span>
          <button type="submit" form="intake-card-form" className={styles.primary}>
            {submitLabel}
            {isEn ? <ArrowRight size={17} /> : <ArrowLeft size={17} />}
          </button>
        </div>
      )}
    >
      <form id="intake-card-form" className={styles.form} onSubmit={handleSubmit}>
        {draft.kind === 'existing' && selected && (
          <div className={styles.summary}>
            <img src={primaryImageOf(selected)} alt={displayName(selected, lang)} />
            <div>
              <h3>{displayName(selected, lang)}</h3>
              <p>{selected.id} · {displayMoney(selected.price, lang)}</p>
              <p>{displayDetails(selected, lang)}</p>
            </div>
          </div>
        )}

        {draft.kind === 'new' && (
          <>
            <ProductMultiImagesPrototype
              lang={lang}
              images={draftImages}
              productName={draft.name}
              onChange={handleImagesChange}
              onResetEmpty={draft.kind === 'new' ? () => handleImagesChange([]) : null}
            />
            {imageError && (
              <p
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  margin: 0,
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--color-red-bg)',
                  color: 'var(--color-red)',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 600,
                }}
              >
                <AlertCircle size={15} aria-hidden="true" />
                <span>{imageError}</span>
              </p>
            )}
            {sceneNotice && (
              <p
                role="status"
                style={{
                  margin: 0,
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--color-gold-bg)',
                  border: '1px solid var(--color-gold)',
                  fontSize: 'var(--font-size-xs)',
                }}
              >
                {sceneNotice}
              </p>
            )}
            <MarketingSceneDraftPrototype
              lang={lang}
              images={draftImages}
              sourceImageId={resolvedSourceId}
              onSourceImageIdChange={(id) => {
                setSceneNotice('');
                setDraft((current) => ({ ...current, sceneSourceId: id }));
              }}
              sourceImage={draft.image}
              sceneImage={draft.sceneImage}
              sampleScene={vaseScene}
              onAddSceneToGallery={() => handleImagesChange(mergeSceneIntoImages(draftImages, draft.sceneImage, { attach: true }))}
              onSceneImageChange={(sceneImage) => {
                setSceneNotice('');
                setDraft((current) => ({
                  ...current,
                  sceneImage,
                  includeMarketingScene: false,
                  sceneSourceId: resolvedSourceId,
                }));
              }}
            />
            <label>
              {isEn ? 'Product Name' : 'اسم الصنف'}
              <input required value={draft.name} onChange={(event) => change('name', event.target.value)} />
            </label>
            <label>
              {isEn ? 'Material & Specifications' : 'المادة والمواصفات'}
              <textarea required rows="3" value={draft.details} onChange={(event) => change('details', event.target.value)} />
            </label>
            <label>
              {isEn ? 'Suggested Price ($)' : 'السعر المقترح'}
              <input required type="number" min="1" value={draft.price} onChange={(event) => change('price', event.target.value)} />
            </label>
          </>
        )}

        <div className={styles.fields}>
          <label>
            {isEn ? 'Incoming Quantity' : 'الكمية الواردة'}
            <input
              type="number"
              min="1"
              step="1"
              required
              value={draft.quantity}
              onChange={(event) => change('quantity', event.target.value)}
            />
          </label>
          <label>
            {isEn ? 'Stock Location' : 'موقع الكمية'}
            {role === 'stores' ? (
              <select value={draft.location} onChange={(event) => change('location', event.target.value)}>
                <option value="الميدان">{displaySite('الميدان', lang)}</option>
                <option value="باب توما">{displaySite('باب توما', lang)}</option>
                <option value="المستودع">{displaySite('المستودع', lang)}</option>
              </select>
            ) : (
              <input readOnly value={location} />
            )}
          </label>
        </div>

        {/* Approved Variant A: Optional Shared QR Card */}
        <section className={qrStyles.inlineQrBox} aria-label={isEn ? 'Optional QR code' : 'رمز QR الاختياري'}>
          <div className={qrStyles.inlineQrHeader}>
            <div className={qrStyles.inlineQrTitle}>
              <QrCode size={20} aria-hidden="true" />
              <div>
                <strong>{isEn ? 'Shared Product QR Code (Optional)' : 'رمز QR مشترك للصنف (اختياري)'}</strong>
                <small>{isEn ? 'One code shared across all units of this SKU for POS scanning & label sheets' : 'رمز واحد مشترك بين كل وحدات الصنف لمسح البيع الحضوري وطباعة الملصقات'}</small>
              </div>
            </div>
            <button
              type="button"
              className={qrStyles.qrToggleBtn}
              aria-pressed={qrEnabled}
              onClick={() => change('enableQr', !qrEnabled)}
            >
              {qrEnabled ? (isEn ? 'Enabled' : 'مفعّل') : (isEn ? 'Enable QR' : 'تفعيل QR')}
            </button>
          </div>
          {qrEnabled && (
            <div className={qrStyles.inlineQrPreview}>
              <div className={qrStyles.inlineQrIdentity}>
                <QrCodeSvg value={previewCode} size={68} />
                <span className={qrStyles.qrCodeBadgeLg} dir="ltr">{previewCode}</span>
              </div>
            </div>
          )}
        </section>
      </form>
    </Modal>
  );
}
