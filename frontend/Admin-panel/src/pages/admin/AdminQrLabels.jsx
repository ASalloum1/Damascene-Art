// The #129 QR label tools for the Admin catalog: the row toggle classes, the one-line selection bar, the
// single-product window (#85 R-QR fc183b12) and the batch review window (#86 24c50983, owner decision Q8 of
// 2026-12-11), mirrored from the store-manager ProductsPage. One DOM order in both languages; `dir` mirrors it.
import { useState } from 'react';
import { FileDown, Minus, Plus, Printer, QrCode, X } from 'lucide-react';
import { countWords } from '../../../../shared/countWords.mjs';
import intakeFrame from '../../../../shared/productIntake.module.css';
import '../../../../shared/approvedRestockTheme.css';
import QrCodePreview from '../../components/products/QrCodePreview.jsx';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import styles from './AdminQrLabels.module.css';

const labelCount = (value) => Math.max(1, Math.min(1000, Number(value) || 1));

function displayQrCurrency(value, english) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const formatted = Number(value).toLocaleString('en-US');
  return english ? `$${formatted}` : `${formatted} $`;
}

function LabelQuantityStepper({ value, onChange, label, english, max = 1000 }) {
  return (
    <div className={styles.qrStepper} role="group" aria-label={label} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <button type="button" aria-label={english ? 'Decrease label count' : 'تقليل عدد الملصقات'} disabled={value <= 1} onClick={() => onChange(Math.max(1, value - 1))}><Minus size={14} aria-hidden="true" /></button>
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
function useLabelExport({ english, format, logName }) {
  const { showToast } = useToast();
  const [creating, setCreating] = useState(false);

  async function exportLabels(action, items) {
    if (!items.length || creating) return;
    setCreating(true);
    try {
      const { generateQrCodeImage } = await import('../../utils/qrCodeImage.js');
      const labels = await Promise.all(items.map(async ({ product, quantity }) => ({
        ...product,
        quantity: labelCount(quantity),
        qrImage: (await generateQrCodeImage(product.qr_code)).dataUrl,
      })));
      const [{ pdf }, { default: QrLabelsDocument }] = await Promise.all([import('@react-pdf/renderer'), import('../../utils/pdf/QrLabelsDocument.jsx')]);
      const url = URL.createObjectURL(await pdf(<QrLabelsDocument labels={labels} format={format} language={english ? 'en' : 'ar'} />).toBlob());

      if (action === 'download') {
        const link = window.document.createElement('a');
        link.href = url;
        link.download = `damascene-art-qr-labels-${format}.pdf`;
        window.document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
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

export function QrSelectionBar({ count, english, onReview, onClear }) {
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
export function QrSingleDialog({ product, english, onClose }) {
  const [quantity, setQuantity] = useState(1);
  const [format, setFormat] = useState('a4');
  const { creating, exportLabels } = useLabelExport({ english, format, logName: 'QrSingleDialog' });
  const items = [{ product, quantity }];
  const lang = english ? 'en' : 'ar';
  const dir = english ? 'ltr' : 'rtl';

  return (
    <Modal
      isOpen
      onClose={() => { if (!creating) onClose(); }}
      title={english ? 'Print Single-Product QR Labels' : 'طباعة ملصقات QR لصنف واحد'}
      size="md"
      variant="approved-restock"
      dir={dir}
      closeLabel={english ? 'Close' : 'إغلاق'}
      footer={(
        <div className={styles.qrModalFooter} lang={lang} dir={dir}>
          <Button variant="outline" icon={Printer} onClick={() => exportLabels('print', items)} loading={creating}>{english ? 'Print' : 'طباعة'}</Button>
          <Button icon={FileDown} onClick={() => exportLabels('download', items)} loading={creating}>{english ? 'Download PDF' : 'تنزيل PDF للمطبعة'}</Button>
        </div>
      )}
    >
      <div className={styles.qrModalContent} lang={lang} dir={dir}>
        <div className={styles.singleQrPreviewCard} lang={lang} dir={dir}>
          <div className={styles.singleQrMeta}>
            <div className={styles.qrLabelTitleRow}><strong>{product.name}</strong><bdi className={`${intakeFrame.qrCodeBadgeLarge} ${styles.qrCodeChip}`}>{product.qr_code}</bdi></div>
            <strong className={styles.singleQrPrice}>{displayQrCurrency(product.price, english)}</strong>
            <small>{english ? 'Shared QR across all units of this product.' : 'رمز QR واحد مشترك لكل وحدات هذا الصنف.'}</small>
          </div>
          <QrCodePreview value={product.qr_code} size={86} className={styles.singleQrPreview} label={english ? `QR code for ${product.name}` : `رمز QR للصنف ${product.name}`} />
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

/** Mounted only while open, so every review starts at one label per product and the A4 sheet. */
export function QrBatchDialog({ products, english, onClose }) {
  const [quantities, setQuantities] = useState({});
  const [format, setFormat] = useState('a4');
  const { creating, exportLabels } = useLabelExport({ english, format, logName: 'QrBatchDialog' });
  const items = products.map((product) => ({ product, quantity: labelCount(quantities[product.id]) }));
  const total = items.reduce((sum, item) => sum + item.quantity, 0);
  const lang = english ? 'en' : 'ar';
  const dir = english ? 'ltr' : 'rtl';

  return (
    <Modal
      isOpen
      onClose={() => { if (!creating) onClose(); }}
      title={english ? `Print Batch QR Labels (${total})` : `طباعة ملصقات QR لعدة أصناف (${total} ملصق)`}
      size="md"
      variant="approved-restock"
      dir={dir}
      closeLabel={english ? 'Close' : 'إغلاق'}
      footer={(
        <div className={`${styles.qrModalFooter} ${styles.qrBatchModalFooter}`} lang={lang} dir={dir}>
          <QrFormatPills format={format} onChange={setFormat} english={english} showDimensions />
          <div className={styles.qrModalFooterActions} lang={lang} dir={dir}>
            <Button variant="outline" icon={Printer} onClick={() => exportLabels('print', items)} loading={creating}>{english ? 'Print' : 'طباعة'}</Button>
            <Button icon={FileDown} onClick={() => exportLabels('download', items)} loading={creating}>{english ? 'Download print PDF' : 'تنزيل PDF للمطبعة'}</Button>
          </div>
        </div>
      )}
    >
      <div className={styles.qrModalContent} lang={lang} dir={dir}>
        <ul className={styles.qrLabelList} aria-label={english ? 'Selected products' : 'الأصناف المحددة'}>
          {items.map(({ product, quantity }) => (
            <li className={styles.qrLabelRow} key={product.id} lang={lang} dir={dir}>
              <span className={styles.qrLabelInfo}>
                <span className={styles.qrLabelTitleRow}><strong>{product.name}</strong><bdi className={`${intakeFrame.qrCodeBadge} ${styles.qrCodeChip}`}>{product.qr_code}</bdi></span>
                <small>{displayQrCurrency(product.price, english)}</small>
              </span>
              <QrCodePreview value={product.qr_code} size={48} className={styles.qrLabelPreview} label={english ? `QR code for ${product.name}` : `رمز QR للصنف ${product.name}`} />
              <LabelQuantityStepper value={quantity} onChange={(value) => setQuantities((current) => ({ ...current, [product.id]: value }))} label={english ? `Labels for ${product.name}` : `ملصقات ${product.name}`} english={english} />
            </li>
          ))}
        </ul>
        {creating ? <p role="status">{english ? 'Preparing the print file…' : 'جارٍ تجهيز ملف الطباعة…'}</p> : null}
      </div>
    </Modal>
  );
}
