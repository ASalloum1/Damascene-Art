// The #129 QR label selection for the Admin catalog: the row toggle classes, the one-line selection bar
// and the batch review window, mirrored from the store-manager ProductsPage and the approved prototype
// (ProductsManagementIntegrationPrototype, commit 24c50983).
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
  const decrease = <button type="button" aria-label={english ? 'Decrease label count' : 'تقليل عدد الملصقات'} disabled={value <= 1} onClick={() => onChange(Math.max(1, value - 1))}><Minus size={14} aria-hidden="true" /></button>;
  const increase = <button type="button" aria-label={english ? 'Increase label count' : 'زيادة عدد الملصقات'} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}><Plus size={14} aria-hidden="true" /></button>;
  return (
    <div className={styles.qrStepper} role="group" aria-label={label} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      {english ? increase : decrease}
      <span aria-live="polite"><bdi>{value}</bdi></span>
      {english ? decrease : increase}
    </div>
  );
}

function QrFormatPills({ format, onChange, english }) {
  const formats = english ? ['thermal', 'a4'] : ['a4', 'thermal'];
  const labels = { a4: 'A4', thermal: english ? 'Thermal 50×30' : 'حراري 50×30' };
  return (
    <div className={styles.qrFormatPills} role="group" aria-label={english ? 'Label format' : 'مقاس الملصق'} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      {formats.map((value) => (
        <button key={value} type="button" aria-pressed={format === value} onClick={() => onChange(value)}>{labels[value]}</button>
      ))}
    </div>
  );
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

/** Mounted only while open, so every review starts at one label per product and the A4 sheet. */
export function QrBatchDialog({ products, english, onClose }) {
  const { showToast } = useToast();
  const [quantities, setQuantities] = useState({});
  const [format, setFormat] = useState('a4');
  const [creating, setCreating] = useState(false);
  const total = products.reduce((sum, product) => sum + labelCount(quantities[product.id]), 0);

  async function exportLabels(action) {
    if (!products.length || creating) return;
    setCreating(true);
    try {
      const { generateQrCodeImage } = await import('../../utils/qrCodeImage.js');
      const labels = await Promise.all(products.map(async (product) => ({
        ...product,
        quantity: labelCount(quantities[product.id]),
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
      console.error('QrBatchDialog.exportLabels: PDF generation failed', { count: products.length, message: error?.message });
      showToast({ message: english ? 'Could not create the label PDF. Try again.' : 'تعذّر إنشاء ملف الملصقات، حاول مرة أخرى.', type: 'error' });
    } finally {
      setCreating(false);
    }
  }

  const pills = <QrFormatPills format={format} onChange={setFormat} english={english} />;
  const actions = english ? (
    <div className={styles.qrModalFooterActions} lang="en" dir="ltr">
      <Button icon={FileDown} iconPosition="end" onClick={() => exportLabels('download')} loading={creating}>Download print PDF</Button>
      <Button variant="outline" icon={Printer} iconPosition="end" onClick={() => exportLabels('print')} loading={creating}>Print</Button>
    </div>
  ) : (
    <div className={styles.qrModalFooterActions} lang="ar" dir="rtl">
      <Button variant="outline" icon={Printer} onClick={() => exportLabels('print')} loading={creating}>طباعة</Button>
      <Button icon={FileDown} onClick={() => exportLabels('download')} loading={creating}>تنزيل PDF للمطبعة</Button>
    </div>
  );

  return (
    <Modal
      isOpen
      onClose={() => { if (!creating) onClose(); }}
      title={english ? `Print Batch QR Labels (${total})` : `طباعة ملصقات QR لعدة أصناف (${total} ملصق)`}
      size="md"
      variant="approved-restock"
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={english ? 'Close' : 'إغلاق'}
      footer={(
        <div className={`${styles.qrModalFooter} ${styles.qrBatchModalFooter}`} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
          {english ? <>{actions}{pills}</> : <>{pills}{actions}</>}
        </div>
      )}
    >
      <div className={styles.qrModalContent} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
        <ul className={styles.qrLabelList} aria-label={english ? 'Selected products' : 'الأصناف المحددة'}>
          {products.map((product) => {
            const stepper = <LabelQuantityStepper value={labelCount(quantities[product.id])} onChange={(value) => setQuantities((current) => ({ ...current, [product.id]: value }))} label={english ? `Labels for ${product.name}` : `ملصقات ${product.name}`} english={english} />;
            const badge = <bdi className={intakeFrame.qrCodeBadge}>{product.qr_code}</bdi>;
            return (
              <li className={styles.qrLabelRow} key={product.id} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
                {english ? stepper : null}
                <span className={styles.qrLabelInfo} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
                  <span className={styles.qrLabelTitleRow}>{english ? <>{badge}<strong>{product.name}</strong></> : <><strong>{product.name}</strong>{badge}</>}</span>
                  <small>{displayQrCurrency(product.price, english)}</small>
                </span>
                <QrCodePreview value={product.qr_code} size={48} className={styles.qrLabelPreview} label={english ? `QR code for ${product.name}` : `رمز QR للصنف ${product.name}`} />
                {english ? null : stepper}
              </li>
            );
          })}
        </ul>
        {creating ? <p role="status">{english ? 'Preparing the print file…' : 'جارٍ تجهيز ملف الطباعة…'}</p> : null}
      </div>
    </Modal>
  );
}
