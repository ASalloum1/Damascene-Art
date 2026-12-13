// R-IMG single (e13c4f18) and R-RS batch (24c50983), using real symbols and lazy PDF adapters.
import { useState } from 'react';
import { Download, Minus, Plus, Printer, QrCode, X } from 'lucide-react';
import { countWords } from './countWords.mjs';
import { MAX_LABEL_COPIES, singleLabelCopies } from './useLabelQueue.js';
import './approvedRestockTheme.css';
import styles from './ProductQrLabels.module.css';

function displayQrCurrency(value, english) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const formatted = Number(value).toLocaleString('en-US');
  return english ? `$${formatted}` : `${formatted} $`;
}

function LabelQuantityStepper({ value, onChange, label, english, min = 1, max = MAX_LABEL_COPIES }) {
  return (
    <div className={styles.qrStepper} role="group" aria-label={label} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <button type="button" aria-label={english ? 'Decrease label count' : 'تقليل عدد الملصقات'} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}><Minus size={14} aria-hidden="true" /></button>
      <span aria-live="polite"><bdi>{value}</bdi></span>
      <button type="button" aria-label={english ? 'Increase label count' : 'زيادة عدد الملصقات'} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}><Plus size={14} aria-hidden="true" /></button>
    </div>
  );
}

function QrFormatPills({ format, onChange, english, showDimensions = false }) {
  const labels = { a4: 'A4', thermal: english ? (showDimensions ? 'Thermal 50×30' : 'Thermal') : (showDimensions ? 'حراري 50×30' : 'حراري') };
  return (
    <div className={styles.qrFormatPills} role="group" aria-label={english ? 'Label format' : 'مقاس الملصق'} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      {['a4', 'thermal'].map((value) => (
        <button key={value} type="button" aria-pressed={format === value} onClick={() => onChange(value)}>{labels[value]}</button>
      ))}
    </div>
  );
}

/** Builds the label PDF for `[{ product, quantity }]` and downloads it or sends it to the print dialog. */
function useLabelExport({ english, format, logName, onClose, ui }) {
  const { showToast } = ui.useToast();
  const [creating, setCreating] = useState(false);

  async function exportLabels(action, items) {
    if (!items.length || creating) return;
    setCreating(true);
    try {
      const url = URL.createObjectURL(await ui.createPdf(items, format, english));
      if (action === 'download') {
        const link = window.document.createElement('a');
        link.href = url;
        link.download = `damascene-art-qr-labels-${format}.pdf`;
        window.document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        onClose();
      } else {
        const frame = window.document.createElement('iframe');
        frame.title = english ? 'QR label print preview' : 'معاينة طباعة ملصقات QR';
        frame.setAttribute('aria-hidden', 'true');
        frame.className = styles.printFrame;
        frame.onload = () => {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
          window.setTimeout(() => {
            frame.remove();
            URL.revokeObjectURL(url);
          }, 60000);
        };
        frame.src = url;
        window.document.body.appendChild(frame);
      }
      showToast({ message: english ? 'QR labels are ready.' : 'جهزت ملصقات QR.', type: 'success' });
    } catch (error) {
      console.error(`${logName}.exportLabels: PDF generation failed`, { count: items.length, message: error?.message });
      showToast({ message: english ? 'Could not create the label PDF. Try again.' : 'تعذّر إنشاء ملف الملصقات، حاول مرة أخرى.', type: 'error' });
    } finally {
      setCreating(false);
    }
  }

  return { creating, exportLabels };
}

export function QrSelectionBar(props) {
  const { count, english, onReview, onClear, Button } = props;
  return (
    <div className={styles.qrSelectionBar} role="region" aria-label={english ? 'QR label selection' : 'تحديد ملصقات QR'}>
      <span className={styles.qrSelectionSummary}><QrCode size={17} aria-hidden="true" /><span>{english ? `${countWords('product', count, 'en')} selected for QR labels` : `محدّد ${countWords('product', count)} لطباعة ملصقات QR`}</span></span>
      <div className={styles.qrSelectionActions}>
        <Button size="sm" icon={Printer} onClick={onReview}>{english ? `Review & Print (${count})` : `مراجعة وطباعة (${count})`}</Button>
        <button type="button" className={styles.clearQrSelection} aria-label={english ? 'Clear selection' : 'إلغاء تحديد الكل'} title={english ? 'Clear all selected products' : 'إلغاء تحديد جميع الأصناف'} onClick={onClear}><X size={16} aria-hidden="true" /></button>
      </div>
    </div>
  );
}

/** «طباعة ملصقات QR لصنف واحد», from the row menu or the details window. Mounted only while open. */
export function QrSingleDialog({ product, location, english, onClose, ui, theme }) {
  const { Button, Modal, QrCodePreview } = ui;
  const [quantity, setQuantity] = useState(() => singleLabelCopies(product, location));
  const [format, setFormat] = useState('a4');
  const { creating, exportLabels } = useLabelExport({ english, format, ui, onClose, logName: 'QrSingleDialog' });
  const items = [{ product, quantity }];
  const lang = english ? 'en' : 'ar';
  const dir = english ? 'ltr' : 'rtl';

  return (
    <Modal
      isOpen
      onClose={() => { if (!creating) onClose(); }}
      title={english ? 'Print Single-Product QR Labels' : 'طباعة ملصقات QR لصنف واحد'}
      size="md"
      variant={ui.variant}
      theme={theme}
      dir={dir}
      closeLabel={english ? 'Close' : 'إغلاق'}
      footer={(
        <div className={styles.qrModalFooter} lang={lang} dir={dir}>
          <Button variant="outline" icon={Printer} onClick={() => exportLabels('print', items)} disabled={!items.length} loading={creating}>{english ? 'Print' : 'طباعة'}</Button>
          <Button icon={Download} onClick={() => exportLabels('download', items)} disabled={!items.length} loading={creating}>{english ? 'Download PDF' : 'تنزيل PDF للمطبعة'}</Button>
        </div>
      )}
    >
      <div className={styles.qrModalContent} data-approved-theme="" lang={lang} dir={dir}>
        <div className={styles.singleQrPreviewCard}>
          <QrCodePreview value={product.qr_code} size={86} className={styles.qrSvg} label={english ? `QR code for ${product.name}` : `رمز QR للصنف ${product.name}`} />
          <div className={styles.inlineQrMeta} data-approved-type-scale="">
            <div className={styles.inlineQrTitleRow}>
              <strong>{product.name}</strong>
              <span className={styles.qrCodeBadge} dir="ltr">{product.qr_code}</span>
            </div>
            <strong className={styles.singleQrPrice}>{displayQrCurrency(product.price, english)}</strong>
            <small>{english ? 'Shared QR across all units of this item' : 'رمز QR واحد مشترك لكل وحدات هذا الصنف'}</small>
          </div>
        </div>
        <div className={styles.qrSheetToolbar} lang={lang} dir={dir}>
          <div className={styles.qrQuantityBlock}>
            <span>{english ? 'Number of labels:' : 'عدد الملصقات:'}</span>
            <LabelQuantityStepper value={quantity} onChange={setQuantity} label={english ? 'Label quantity' : 'عدد الملصقات'} english={english} />
          </div>
          <QrFormatPills format={format} onChange={setFormat} english={english} />
        </div>
        {creating ? <p role="status">{english ? 'Preparing the print file…' : 'جارٍ تجهيز ملف الطباعة…'}</p> : null}
      </div>
    </Modal>
  );
}

export function QrBatchDialog({ queue, english, onClose, ui, theme }) {
  const { Button, Modal, QrCodePreview } = ui;
  const { items, setQueuedQty } = queue;
  const [format, setFormat] = useState('a4');
  const { creating, exportLabels } = useLabelExport({ english, format, ui, onClose, logName: 'QrBatchDialog' });
  const total = items.reduce((sum, item) => sum + item.quantity, 0);
  const lang = english ? 'en' : 'ar';
  const dir = english ? 'ltr' : 'rtl';

  return (
    <Modal
      isOpen
      onClose={() => { if (!creating) onClose(); }}
      title={english ? `Print Batch QR Labels (${total})` : `طباعة ملصقات QR لعدة أصناف (${total} ملصق)`}
      size="md"
      variant={ui.variant}
      theme={theme}
      dir={dir}
      closeLabel={english ? 'Close' : 'إغلاق'}
      footer={(
        <div className={`${styles.qrModalFooter} ${styles.qrBatchModalFooter}`} lang={lang} dir={dir}>
          <QrFormatPills format={format} onChange={setFormat} english={english} showDimensions />
          <div className={styles.qrModalFooterActions} lang={lang} dir={dir}>
            <Button variant="outline" icon={Printer} onClick={() => exportLabels('print', items)} disabled={!items.length} loading={creating}>{english ? 'Print' : 'طباعة'}</Button>
            <Button icon={Download} onClick={() => exportLabels('download', items)} disabled={!items.length} loading={creating}>{english ? 'Download print PDF' : 'تنزيل PDF للمطبعة'}</Button>
          </div>
        </div>
      )}
    >
      <div className={styles.qrModalContent} data-approved-theme="" lang={lang} dir={dir}>
        <ul className={styles.qrLabelList} aria-label={english ? 'Selected products' : 'الأصناف المحددة'}>
          {items.map(({ product, quantity }) => (
            <li key={product.id} className={styles.qrLabelRow}>
              <div className={styles.pickerRowInfo}>
                {/* R-RS: 42px of modules, plus V8's 8px quiet zone on each side and a 1px frame. */}
                <QrCodePreview value={product.qr_code} size={60} className={styles.qrSvg} label={english ? `QR code for ${product.name}` : `رمز QR للصنف ${product.name}`} />
                <div className={styles.inlineQrMeta} data-approved-type-scale="">
                  <div className={styles.inlineQrTitleRow}>
                    <strong>{product.name}</strong>
                    <span className={styles.qrCodeBadge} dir="ltr">{product.qr_code}</span>
                  </div>
                  <small>{displayQrCurrency(product.price, english)}</small>
                </div>
              </div>
              <LabelQuantityStepper value={quantity} min={0} onChange={(value) => setQueuedQty(product.id, value)} label={english ? `Labels for ${product.name}` : `ملصقات ${product.name}`} english={english} />
            </li>
          ))}
        </ul>
        {!items.length && (
          <p role="status" className={styles.empty}>
            {english ? 'No products selected for label printing.' : 'لا توجد أصناف محدّدة حالياً للطباعة.'}
          </p>
        )}
        {creating ? <p role="status">{english ? 'Preparing the print file…' : 'جارٍ تجهيز ملف الطباعة…'}</p> : null}
      </div>
    </Modal>
  );
}
