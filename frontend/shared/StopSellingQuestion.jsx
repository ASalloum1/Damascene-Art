import ConfirmModal from './ui/ConfirmModal.jsx';

/**
 * One press takes everything a store has off the site, so it asks first: on the stores page, and at the foot of the
 * products page. Selling again needs no question.
 *
 * @param {string|null} name — the store that is about to stop; null while nothing is asked
 */
export default function StopSellingQuestion({ name, english, loading, onClose, onConfirm, dialogProps }) {
  return (
    <ConfirmModal
      dialogProps={dialogProps}
      cancelLabel={english ? 'Cancel' : 'إلغاء'}
      isOpen={name !== null}
      onClose={onClose}
      onConfirm={onConfirm}
      loading={loading}
      title={english ? 'Stop selling online' : 'إيقاف البيع أونلاين'}
      message={english
        ? <>The stock of <bdi>{name}</bdi> will no longer be sold online. The settings of each product stay as they are, and you can turn it on again at any time.</>
        : <>لن يُباع مخزون «<bdi>{name}</bdi>» أونلاين بعد الآن. تبقى إعدادات كل منتج كما هي، ويمكنك تشغيله من جديد في أي وقت.</>}
      confirmLabel={english ? 'Stop' : 'إيقاف'}
    />
  );
}
