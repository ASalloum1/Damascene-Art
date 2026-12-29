// ProductIntakeDialogPrototype (R-IMG e13c4f18) and the R-QR fc183b12 inline toggle.
import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { GalleryModeContext } from './galleryModeContext.js';
import { ArrowLeft, ArrowRight, Package, QrCode } from 'lucide-react';
import CategoryPickerField from './CategoryPickerField.jsx';
import { focusFirstInvalid } from './focusFirstInvalid.mjs';
import LoadFailure from './LoadFailure.jsx';
import { productCode } from './productCode.mjs';
import { moneyText } from './productRequestLabels.js';
import { storeDisplayName } from './storeDisplayName.mjs';
import { UnsavedChangesContext, unkeptScene, useUnsavedChanges } from './unsavedChanges.js';
import { useMediaQuery } from './useMediaQuery.js';
import useProductDraftCheck from './useProductDraftCheck.js';
import Switch from './ui/Switch.jsx';
import intake from './productIntake.module.css';
import styles from './ProductForm.module.css';

export function FieldError({ id, message }) {
  return message ? <span id={id} role="alert" className={styles.error}>{message}</span> : null;
}

/** A label, its control and the error under it. The control takes the props `children` is called with. */
export function ProductField({ label, error, hintId, className = styles.field, children }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={className}>
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': [hintId, error && errorId].filter(Boolean).join(' ') || undefined,
      })}
      <FieldError id={errorId} message={error} />
    </div>
  );
}

export function ProductSummary(props) {
  const { selected, english, imageSrc, QrCodePreview } = props;
  const [failed, setFailed] = useState(false);
  return (
    <div className={styles.summary}>
      {imageSrc && !failed
        ? <img className={styles.photo} src={imageSrc} alt={selected.name} onError={() => setFailed(true)} />
        : <span className={styles.photo}><Package aria-hidden="true" size={40} /></span>}
      <div>
        <h3><bdi>{selected.name}</bdi></h3>
        <p>
          {!selected.qr_code && <><bdi dir="ltr">{productCode(selected.id)}</bdi> · </>}
          <bdi dir="ltr">{moneyText(selected.price, english)}</bdi>
        </p>
        <p dir={selected.details ? 'auto' : undefined}>{selected.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</p>
      </div>
      {selected.qr_code && (
        <div className={styles.summaryQr}>
          <QrCodePreview value={selected.qr_code} size={86} label={english ? `QR code for ${selected.name}` : `رمز QR للمنتج ${selected.name}`} />
          <bdi dir="ltr" className={intake.qrCodeBadgeLarge}>{selected.qr_code}</bdi>
        </div>
      )}
    </div>
  );
}

// Where both parts fit, the photos stand beside the fields. A narrower window shows one at a time under two tabs.
const BESIDE = '(min-width: 960px)';

// Both parts stay mounted in one place of the tree, so drafts, pending uploads and validation survive a tab change
// and a window that grows or shrinks.
export function ProductForm({ id, className, english, Tabs, gallery, branch, edited, check, children, onSubmit }) {
  const [active, setActive] = useState('product-photos');
  const beside = useMediaQuery(BESIDE);
  const guard = useContext(UnsavedChangesContext);
  const form = useRef(null);
  const pictures = useRef(null);
  const [submissionErrors, setSubmissionErrors] = useState(null);
  const tabs = [
    { id: 'product-photos', label: english ? 'Photos & scene' : 'الصور والمشهد' },
    { id: 'product-info', label: english ? 'Information' : 'المعلومات' },
  ];

  async function submit(event) {
    event.preventDefault();
    const problems = check();
    const wrong = Object.keys(problems).length > 0;
    // Saving closes the window, and a scene that was not added to the photos goes with it.
    const scene = unkeptScene();
    if (!wrong && guard && scene && !await guard.confirmDiscard(scene)) return;
    const invalid = wrong ? problems : await onSubmit(event);
    if (!invalid || !Object.keys(invalid).length) return;
    setActive(invalid.photos ? 'product-photos' : 'product-info');
    setSubmissionErrors(invalid);
  }

  useLayoutEffect(() => {
    if (!submissionErrors) return;
    if (submissionErrors.photos) pictures.current.querySelector('[role="button"]')?.focus();
    else focusFirstInvalid(form);
  }, [submissionErrors]);

  const fields = <form ref={form} id={id} className={className} data-edited={edited} onSubmit={submit} noValidate>{children}</form>;
  if (!Tabs) return fields;

  const part = (tab) => ({
    role: beside ? 'group' : 'tabpanel',
    id: `tabpanel-${tab.id}`,
    'aria-label': tab.label,
    hidden: !beside && active !== tab.id,
  });
  return (
    <div className={beside ? styles.beside : styles.editPanels}>
      {beside ? null : (
        <Tabs small label={english ? 'Product form sections' : 'أقسام نموذج المنتج'} tabs={tabs} activeTab={active} onChange={setActive} panelId={(tab) => `tabpanel-${tab}`} />
      )}
      <div key="photos" {...part(tabs[0])} ref={pictures}>
        <GalleryModeContext.Provider value={branch ? 'branch' : 'direct'}>
          <div className={styles.editPanels}>{gallery}</div>
        </GalleryModeContext.Provider>
      </div>
      <div key="fields" {...part(tabs[1])}>
        {fields}
      </div>
    </div>
  );
}

export function OrderLimitField({ english, value, onChange, error, busy }) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{english ? 'Max quantity per order' : 'أقصى كمية بالطلب'}</label>
      <input id={id} name="max_quantity_per_order" dir="ltr" inputMode="numeric"
        autoComplete="off" readOnly={busy} value={value}
        aria-invalid={Boolean(error)} aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)} />
      <div id={`${id}-hint`} className={styles.hint}>
        {error ? <FieldError message={error} />
          : (english ? 'Leave blank to use the global limit.' : 'اتركه فارغاً لاستخدام الحد العام.')}
      </div>
    </div>
  );
}

export function DescriptionField({ label, name = 'details', value, onChange, error, required, maxLength, className }) {
  return (
    <ProductField label={label} error={error} className={className}>
      {(field) => (
        <textarea {...field} name={name} autoComplete="off" dir="auto" placeholder=" " required={required} maxLength={maxLength} rows={1}
          className={styles.growingDetails} value={value} onChange={(event) => onChange(event.target.value)} />
      )}
    </ProductField>
  );
}

/** The longest description the server takes, in each language. */
const DESCRIPTION_MAX = 10000;

/** The description in Arabic and, for whoever may write one, in English (ADR 0038). Nothing translates it. */
export function ProductDescriptions({ label, draft, english, change, errors, withEnglish, required, busy }) {
  const hintId = useId();
  const arabic = (
    <DescriptionField label={label} value={draft.details} required={required} maxLength={DESCRIPTION_MAX}
      onChange={(value) => change('details', value)} error={errors.details} />
  );
  if (!withEnglish) return arabic;
  return (
    <div className={styles.paired}>
      <div className={styles.name}>{arabic}</div>
      <div className={styles.name}>
        <ProductField label={english ? 'English description (optional)' : 'الوصف بالإنجليزية (اختياري)'} error={errors.details_en} hintId={hintId}>
          {(field) => (
            <textarea {...field} name="details_en" autoComplete="off" dir="ltr" lang="en" placeholder=" " readOnly={busy} maxLength={DESCRIPTION_MAX} rows={1}
              className={styles.growingDetails} value={draft.details_en} onChange={(event) => change('details_en', event.target.value)} />
          )}
        </ProductField>
        <p id={hintId} className={styles.hint}>
          {english ? 'Leave it empty and the English site shows the Arabic description.' : 'إن تركته فارغاً، يظهر الوصف العربي في الموقع الإنجليزي.'}
        </p>
      </div>
    </div>
  );
}

/** The English name's limit, as the server's ProductNameTranslator::MAX_LENGTH (ADR 0038). */
const ENGLISH_NAME_MAX = 70;

// Staff enter a manual name here. The queued translation is display-only (ADR 0038).
export function ProductNames({ draft, english, change, errors, withEnglish, nameLabel, busy }) {
  const nameHintId = useId();
  const englishHintId = useId();
  const name = (
    <ProductField label={nameLabel ?? (english ? 'Product Name' : 'اسم المنتج')} error={errors.name} hintId={withEnglish && nameHintId}>
      {(field) => (
        <input {...field} name="name" autoComplete="off" dir="auto" placeholder=" " required readOnly={busy} maxLength={255} value={draft.name}
          onChange={(event) => change('name', event.target.value)} />
      )}
    </ProductField>
  );
  if (!withEnglish) return name;
  return (
    <div className={styles.paired}>
      <div className={styles.name}>
        {name}
        <p id={nameHintId} className={styles.hint}>
          {english
            ? 'The product type, then its material, then what sets it apart, in 3 to 7 words. Example: '
            : 'نوع المنتج ثم المادة ثم السمة المميزة، من 3 إلى 7 كلمات. مثال: '}
          <bdi dir="rtl">صينية نحاس محفورة، دائرية 40 سم</bdi>
        </p>
      </div>
      <div className={styles.name}>
        <ProductField label={english ? 'English name (optional)' : 'الاسم بالإنجليزية (اختياري)'} error={errors.name_en} hintId={englishHintId}>
          {(field) => (
            <input {...field} name="name_en" autoComplete="off" readOnly={busy} dir="ltr" lang="en" maxLength={ENGLISH_NAME_MAX}
              value={draft.name_en} onChange={(event) => change('name_en', event.target.value)} />
          )}
        </ProductField>
        <p id={englishHintId} className={styles.hint}>
          {english
            ? 'Leave it empty and the site translates the Arabic name. Example: '
            : 'إن تركته فارغاً، يترجم الموقع الاسم العربي تلقائياً. مثال: '}
          <bdi dir="ltr">Engraved Copper Tray, Round, 40 cm</bdi>
        </p>
      </div>
    </div>
  );
}

export function PriceField({ label, value, onChange, error, className }) {
  return (
    <ProductField label={label} error={error} className={className}>
      {(field) => (
        <input {...field} name="price" autoComplete="off" dir="ltr" required type="number" min="0" step="0.01" value={value}
          onChange={(event) => onChange(event.target.value)} />
      )}
    </ProductField>
  );
}

export function ProductFields({ draft, english, change, priceLabel, errors, detailsRequired = true, withEnglish = false,
  withOrderLimit = false, categories, busy, quantity, location }) {
  const price = <PriceField label={priceLabel} value={draft.price} onChange={(value) => change('price', value)} error={errors.price} />;
  const detailsLabel = english ? 'Material & Specifications' : 'المادة والمواصفات';
  return (
    <>
      <ProductNames draft={draft} english={english} change={change} errors={errors} withEnglish={withEnglish} busy={busy} />
      {categories && (
        <CategoryPickerField
          categories={categories}
          value={draft.category_id ?? ''}
          onChange={(nextValue) => change('category_id', nextValue)}
          english={english}
          disabled={busy}
          error={errors.category_id}
        />
      )}
      <ProductDescriptions label={detailsLabel} draft={draft} english={english} change={change} errors={errors}
        withEnglish={withEnglish} required={detailsRequired} busy={busy} />
      {location || withOrderLimit ? (
        <div className={styles.paired}>
          {price}
          {location}
          {withOrderLimit && quantity}
          {withOrderLimit && (
            <OrderLimitField english={english} value={draft.max_quantity_per_order} error={errors.max_quantity_per_order}
              onChange={(value) => change('max_quantity_per_order', value)} />
          )}
        </div>
      ) : price}
      {!withOrderLimit && quantity}
    </>
  );
}

export default function ProductIntakeDialog({
  ui, english, theme, selected, imageSrc, draft, change, errors: refusals, edited, onClose, onSubmit, busy,
  footerNote, submitLabel, locations, location, loadError, retry, qrEnabled, setQrEnabled, withEnglish = false, branch = false, categories, children, Tabs,
  missingPhoto = false, onMissingPhoto, refusal,
}) {
  const { Button, Modal, QrCodePreview } = ui;
  const admin = Boolean(locations);
  const formId = admin ? 'admin-direct-add' : 'intake-form';
  const { requestClose } = useUnsavedChanges(edited, onClose, unkeptScene);
  const { errors, check } = useProductDraftCheck(draft, refusals, {
    english,
    fields: [...(selected ? [] : ['name', 'details', 'price']), 'quantity', ...(admin ? ['store_id'] : [])],
  });
  // Everything that is wrong is said at once, the photo too.
  function checkAll() {
    const problems = check();
    if (!missingPhoto) return problems;
    onMissingPhoto();
    return { ...problems, photos: true };
  }
  const quantityLabel = !selected ? (english ? 'Available quantity' : 'الكمية المتاحة')
    : admin ? (english ? 'Quantity' : 'الكمية') : (english ? 'Incoming quantity' : 'الكمية الواردة');
  const quantity = (
    <ProductField label={quantityLabel} error={errors.quantity}>
      {(field) => (
        <input
          {...field}
          type="number" name="quantity" autoComplete="off" dir="ltr"
          min="1"
          step="1"
          inputMode="numeric"
          required
          value={draft.quantity}
          onChange={(event) => change('quantity', event.target.value)}
        />
      )}
    </ProductField>
  );
  const stockLocation = (
    <ProductField label={admin ? (english ? 'Location' : 'الموقع') : (english ? 'Stock Location' : 'موقع الكمية')} error={errors.store_id}>
      {(field) => (admin ? (
        <select {...field} name="store_id" required value={draft.store_id} onChange={(event) => change('store_id', event.target.value)}>
          <option value="">{english ? 'Choose a store or the warehouse' : 'اختر متجرًا أو مستودعًا'}</option>
          {locations.map((site) => (
            <option key={site.id} value={site.id}>{storeDisplayName(site, english)}</option>
          ))}
        </select>
      ) : (
        <input {...field} name="location" readOnly value={location} />
      ))}
    </ProductField>
  );
  return (
    <Modal
      isOpen
      onClose={busy ? undefined : requestClose}
      closeOnBackdrop={!busy}
      title={!selected ? (english ? 'Add New Product' : 'إضافة منتج جديد') : (english ? 'Add Stock to Existing Product' : 'إضافة كمية لمنتج موجود')}
      variant="approved-restock"
      theme={theme}
      closeLabel={english ? 'Close' : 'إغلاق'}
      dir={english ? 'ltr' : 'rtl'}
      size={selected ? 'lg' : 'wide'}
      footer={(
        <div className={styles.formFooter}>
          <span>{footerNote}</span>
          <Button type="submit" form={formId} icon={english ? ArrowRight : ArrowLeft} iconPosition="end"
            disabled={Boolean(refusal) || (admin && !locations.length)} loading={busy}>{submitLabel}</Button>
        </div>
      )}
    >
      {refusal}
      {/* A new product's photos are unsaved drafts in every role: removing one needs no confirm (#344, D20). */}
      <ProductForm id={formId} english={english} Tabs={selected ? undefined : Tabs} gallery={children} className={`${styles.form} ${intake.intakeWindow}`}
        edited={edited} check={checkAll} onSubmit={onSubmit}>
        {selected ? (
          <ProductSummary selected={selected} english={english} imageSrc={imageSrc} QrCodePreview={QrCodePreview} />
        ) : (
          <ProductFields draft={draft} english={english} change={change} errors={errors} withEnglish={withEnglish}
            categories={categories} busy={busy} withOrderLimit={!branch}
            quantity={quantity} location={stockLocation}
            priceLabel={admin ? (english ? 'Approved price' : 'السعر المعتمد') : (english ? 'Suggested price' : 'السعر المقترح')} />
        )}
        {selected && <div className={styles.fields}>{quantity}{stockLocation}</div>}
        {loadError && (
          <LoadFailure inPanel compact title={english ? 'Could not load the locations' : 'تعذّر تحميل المواقع'} onRetry={retry} />
        )}
        {!selected && (
          <section className={styles.qrChoice} aria-labelledby="product-qr-heading">
            <QrCode size={20} aria-hidden="true" />
            <div>
              <strong id="product-qr-heading">{english ? 'Shared Product QR Code (Optional)' : 'رمز QR مشترك للمنتج (اختياري)'}</strong>
              <small>{english ? 'One code shared across all units of this SKU for POS scanning & label sheets' : 'رمز واحد مشترك بين كل وحدات المنتج لمسح البيع الحضوري وطباعة الملصقات'}</small>
            </div>
            <Switch checked={qrEnabled} onChange={() => setQrEnabled(!qrEnabled)} name={english ? 'Create the QR code' : 'إنشاء رمز QR'} states={english ? ['Yes', 'No'] : ['نعم', 'لا']} />
          </section>
        )}
      </ProductForm>
    </Modal>
  );
}
