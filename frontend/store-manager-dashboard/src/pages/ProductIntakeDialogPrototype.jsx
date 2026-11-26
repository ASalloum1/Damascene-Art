// Approved Variant A intake creation dialog with optional shared QR preview.
import { ArrowLeft, ArrowRight, QrCode } from 'lucide-react';
import Modal from '../components/ui/Modal.jsx';
import PrototypePhotoUpload from './PrototypePhotoUpload.jsx';
import MarketingSceneDraftPrototype from './MarketingSceneDraftPrototype.jsx';
import { prototypePhoto } from './productRequestPrototypePhotos.js';
import { QrCodeSvg, displayDetails, displayMoney, displayName, displaySite, qrCodeFor } from './qrLabelPrototypeUtils.jsx';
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
  const location = role === 'branch' ? displaySite('الميدان', lang) : role === 'online' ? displaySite('الأونلاين', lang) : displaySite(draft.location, lang);
  const change = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const qrEnabled = Boolean(draft.enableQr);
  const previewCode = qrCodeFor(draft.kind === 'existing' && selected ? selected.id : 'DA-601');

  const submitLabel = role === 'branch'
    ? (isEn ? 'Submit Add Request' : 'إرسال طلب الإضافة')
    : (isEn ? 'Add & Approve Now' : 'إضافة واعتماد مباشرة');

  const footerNote = role === 'branch'
    ? (isEn ? 'Pending review; stock updates after approval' : 'طلب للمراجعة، الرصيد يتغيّر بعد الاعتماد')
    : (isEn ? 'Direct addition to selected location' : 'إضافة مباشرة إلى الموقع المحدّد');

  return (
    <Modal
      isOpen={open}
      onClose={() => setOpen(false)}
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
      <form id="intake-card-form" className={styles.form} onSubmit={submit}>
        {draft.kind === 'existing' && selected && (
          <div className={styles.summary}>
            <img src={prototypePhoto(selected)} alt={displayName(selected, lang)} />
            <div>
              <h3>{displayName(selected, lang)}</h3>
              <p>{selected.id} · {displayMoney(selected.price, lang)}</p>
              <p>{displayDetails(selected, lang)}</p>
            </div>
          </div>
        )}

        {draft.kind === 'new' && (
          <>
            <PrototypePhotoUpload
              lang={lang}
              image={draft.image}
              required
              onChange={(image) => setDraft((current) => ({ ...current, image, sceneImage: '', includeMarketingScene: false }))}
            />
            <MarketingSceneDraftPrototype
              lang={lang}
              sourceImage={draft.image}
              sceneImage={draft.sceneImage}
              sampleScene={vaseScene}
              includeScene={draft.includeMarketingScene}
              onSceneImageChange={(sceneImage) => change('sceneImage', sceneImage)}
              onIncludeSceneChange={(includeMarketingScene) => change('includeMarketingScene', includeMarketingScene)}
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
