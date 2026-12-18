import QrCodePreview from '../components/products/QrCodePreview.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import { useToast } from '../components/ui/toastContext.js';

async function createPdf(items, format, english) {
  const [{ generateQrCodeImage }, { pdf }, { default: QrLabelsDocument }] = await Promise.all([
    import('../utils/qrCodeImage.js'),
    import('../utils/pdf/loadPdfRenderer.js').then(({ loadPdfRenderer }) => loadPdfRenderer()),
    import('../utils/pdf/QrLabelsDocument.jsx'),
  ]);
  const labels = await Promise.all(items.map(async ({ product, quantity }) => ({
    ...product,
    quantity,
    qrImage: (await generateQrCodeImage(product.qr_code)).dataUrl,
  })));
  return pdf(<QrLabelsDocument labels={labels} format={format} language={english ? 'en' : 'ar'} />).toBlob();
}

export const labelUi = { Button, ConfirmModal, Modal, QrCodePreview, useToast, createPdf, variant: 'approved-qr' };
