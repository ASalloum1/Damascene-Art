// Approved BranchInventoryPrototype extended for Issue #86:
// Multi-select products with a single-line selection bar that opens a Modal (popup window) for optional quantities & submission.
// Full AR/EN + Light/Dark support. Restock request tracking lives exclusively in "طلباتي" / "My Requests".
import { useEffect, useState } from 'react';
import { Package, AlertTriangle, XCircle, Send, Plus, Check, Trash2, X, ClipboardList, Search } from 'lucide-react';
import StatCard from '../components/ui/StatCard.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Button from '../components/ui/Button.jsx';
import Badge from '../components/ui/Badge.jsx';
import Modal from '../components/ui/Modal.jsx';
import {
  PRODUCT_EN_NAMES,
  displayCount,
  displayName,
  displaySite,
  pluralItems,
  pluralProducts,
} from './qrLabelPrototypeUtils.jsx';
import styles from './ProductsManagementIntegrationPrototype.module.css';
import inventory from './BranchInventoryPrototype.module.css';
import { prototypePhoto } from './productRequestPrototypePhotos.js';

export default function BranchInventoryPrototype({
  cards,
  location,
  role,
  lang = 'ar',
  openProduct,
  active,
  refillDraft,
  setRefillDraft,
  onSubmitRestock,
  onOpenMyRequests,
}) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [hasQtyError, setHasQtyError] = useState(false);
  const [invalidIds, setInvalidIds] = useState(() => new Set());

  const isEn = lang === 'en';
  const canRequest = role === 'branch' || role === 'online';
  const draftItems = refillDraft.items || [];
  const notice = refillDraft.notice || '';

  useEffect(() => {
    if (refillDraft.openModal && draftItems.length > 0) {
      setModalOpen(true);
      setRefillDraft((current) => ({ ...current, openModal: false }));
    }
  }, [refillDraft.openModal, draftItems.length, setRefillDraft]);

  const isRestockModalOpen = modalOpen && draftItems.length > 0;
  const effectiveHasQtyError = hasQtyError && draftItems.some((item) => invalidIds.has(item.productId));

  if (!active) return null;

  const setItems = (updater) =>
    setRefillDraft((current) => ({
      ...current,
      items: typeof updater === 'function' ? updater(current.items || []) : updater,
    }));
  const setNotice = (value) => setRefillDraft((current) => ({ ...current, notice: value }));

  const rows = cards
    .filter((card) => (role === 'stores' ? true : card.locations?.includes(location)))
    .map((card) => ({
      ...card,
      stock:
        role === 'stores'
          ? Object.values(card.stockByLocation || {}).reduce((a, b) => a + b, 0)
          : card.stockByLocation[location] || 0,
    }));

  const low = rows.filter((card) => card.stock > 0 && card.stock <= 3);
  const empty = rows.filter((card) => card.stock === 0);
  const byMetric = filter === 'low' ? low : filter === 'empty' ? empty : rows;
  const q = search.trim().toLocaleLowerCase();
  const visible = q
    ? byMetric.filter((card) => `${card.name} ${PRODUCT_EN_NAMES[card.id]?.name || ''} ${card.id} ${card.details || ''}`.toLocaleLowerCase().includes(q))
    : byMetric;

  const stockBadge = (card) => (
    <Badge
      text={
        card.stock === 0
          ? isEn ? 'Out of stock' : 'نافد'
          : card.stock <= 3
          ? isEn ? 'Low stock' : 'منخفض'
          : isEn ? 'In stock' : 'متوفر'
      }
      variant={card.stock === 0 ? 'danger' : card.stock <= 3 ? 'warning' : 'success'}
    />
  );

  function toggleItem(card) {
    setNotice('');
    setInvalidIds((prev) => {
      if (!prev.has(card.id)) return prev;
      const next = new Set(prev);
      next.delete(card.id);
      if (next.size === 0) setHasQtyError(false);
      return next;
    });
    setItems((prev) =>
      prev.some((i) => i.productId === card.id)
        ? prev.filter((i) => i.productId !== card.id)
        : [...prev, { productId: card.id, qty: '' }]
    );
  }

  function updateQty(productId, qty) {
    setInvalidIds((prev) => {
      if (!prev.has(productId)) return prev;
      const next = new Set(prev);
      next.delete(productId);
      if (next.size === 0) setHasQtyError(false);
      return next;
    });
    setItems((prev) => prev.map((i) => (i.productId === productId ? { ...i, qty } : i)));
  }

  function closeRestockModal() {
    setModalOpen(false);
    setHasQtyError(false);
    setInvalidIds(new Set());
  }

  function submitRequest(event) {
    event.preventDefault();
    if (!draftItems.length || !onSubmitRestock) return;
    const badIds = new Set();
    for (const item of draftItems) {
      const raw = String(item.qty ?? '').trim();
      if (raw === '') continue;
      if (!/^\d+$/.test(raw) || Number(raw) < 1) {
        badIds.add(item.productId);
      }
    }
    if (badIds.size > 0) {
      setInvalidIds(badIds);
      setHasQtyError(true);
      return;
    }
    setInvalidIds(new Set());
    setHasQtyError(false);
    const id = onSubmitRestock(draftItems, location);
    setItems([]);
    setModalOpen(false);
    setNotice(
      isEn
        ? `Restock request ${id} (${pluralItems(draftItems.length, 'en')}) sent to Stores Manager. Track it in My Requests.`
        : `تم إرسال طلب التعبئة ${id} (${pluralItems(draftItems.length, 'ar')}) إلى مدير المتاجر. يمكنك متابعته في «طلباتي».`
    );
  }

  const siteTitle = displaySite(location, lang);

  return (
    <section className={inventory.workspace} aria-label={isEn ? 'Site inventory' : 'مخزون الموقع'}>
      <div className={inventory.metrics}>
        {[
          ['all', role === 'stores' ? (isEn ? 'All Products' : 'كل الأصناف') : (isEn ? 'Site Products' : 'أصناف الموقع'), rows.length, Package, 'blue'],
          ['low', isEn ? 'Low Stock' : 'مخزون منخفض', low.length, AlertTriangle, 'orange'],
          ['empty', isEn ? 'Out of Stock' : 'نافد المخزون', empty.length, XCircle, 'red'],
        ].map(([key, label, value, icon, color]) => (
          <button
            key={key}
            className={styles.stockMetric}
            aria-label={`${label} ${displayCount(value)}`}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            <StatCard icon={icon} label={label} value={displayCount(value)} color={color} />
          </button>
        ))}
      </div>

      {notice && (
        <div className={inventory.notice} role="status">
          <span>{notice}</span>
          {onOpenMyRequests && (
            <Button size="sm" variant="outline" icon={ClipboardList} onClick={onOpenMyRequests}>
              {isEn ? 'Open My Requests' : 'فتح «طلباتي»'}
            </Button>
          )}
        </div>
      )}

      {canRequest && draftItems.length > 0 && (
        <div
          role="region"
          aria-label={isEn ? 'Restock selection bar' : 'شريط طلب التعبئة'}
          className={inventory.selectionBar}
        >
          <span className={inventory.selectionSummary}>
            {isEn
              ? `${pluralProducts(draftItems.length, 'en')} selected for restock`
              : `تم تحديد ${pluralProducts(draftItems.length, 'ar')} لطلب التعبئة`}
          </span>
          <div className={inventory.selectionActions}>
            <Button size="sm" icon={Send} onClick={() => setModalOpen(true)}>
              {isEn
                ? `Review & Send Restock (${draftItems.length})`
                : `مراجعة وإرسال طلب التعبئة (${draftItems.length})`}
            </Button>
            <button
              type="button"
              aria-label={isEn ? 'Clear selection' : 'إلغاء تحديد الكل'}
              onClick={() => setItems([])}
              className={inventory.selectionClearBtn}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <section className={inventory.panel} aria-label={isEn ? 'Product stock levels' : 'أرصدة الأصناف'}>
        <div className={inventory.heading}>
          <div>
            <h2>
              {role === 'stores'
                ? isEn ? 'Warehouse & Branch Stock' : 'أرصدة المستودع والفروع'
                : isEn ? `${siteTitle} Stock` : `أرصدة ${siteTitle}`}
            </h2>
            <p>
              {isEn
                ? `Alert at 3 units or less.${canRequest ? ' Select products then click Review & Send Restock.' : ''}`
                : `تنبيه عند 3 قطع أو أقل.${canRequest ? ' حدّد الأصناف المطلوبة ثم اضغط «مراجعة وإرسال طلب التعبئة».' : ''}`}
            </p>
          </div>
          <div className={inventory.searchField}>
            <Search size={15} aria-hidden="true" className={inventory.searchIcon} />
            <input
              type="text"
              aria-label={isEn ? 'Search stock items' : 'بحث في أرصدة الأصناف'}
              placeholder={isEn ? 'Search by name or SKU...' : 'بحث بالاسم أو الكود...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${inventory.searchInput} ${search ? inventory.searchInputHasValue : ''}`}
            />
            {search && (
              <button
                type="button"
                aria-label={isEn ? 'Clear search' : 'مسح البحث'}
                onClick={() => setSearch('')}
                className={inventory.searchClearBtn}
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className={`${inventory.table} ${inventory.stockTable}`}>
          <DataTable
            lang={lang}
            rows={visible}
            emptyState={
              <div className={inventory.empty}>
                {q ? <Search size={28} aria-hidden="true" /> : <Package size={28} aria-hidden="true" />}
                <strong>
                  {q
                    ? isEn
                      ? 'No products match your search'
                      : 'لا توجد أصناف مطابقة للبحث'
                    : filter === 'empty'
                    ? isEn
                      ? 'No out-of-stock products'
                      : 'لا توجد أصناف نافدة المخزون'
                    : filter === 'low'
                    ? isEn
                      ? 'No low-stock products'
                      : 'لا توجد أصناف منخفضة المخزون'
                    : isEn
                    ? 'No products available'
                    : 'لا توجد أصناف متوفرة'}
                </strong>
                {q ? (
                  <Button size="sm" variant="outline" onClick={() => setSearch('')}>
                    {isEn ? 'Clear search' : 'مسح البحث'}
                  </Button>
                ) : filter !== 'all' ? (
                  <Button size="sm" variant="outline" onClick={() => setFilter('all')}>
                    {isEn ? 'Show all products' : 'عرض كل الأصناف'}
                  </Button>
                ) : null}
              </div>
            }
            headers={[
              {
                key: 'name',
                label: isEn ? 'Product' : 'الصنف',
                render: (_, card) => (
                  <div className={inventory.productCell}>
                    <img src={prototypePhoto(card)} alt={displayName(card, lang)} />
                    <div>
                      <button className={`${styles.productName} ${inventory.product}`} onClick={() => openProduct(card)}>
                        <strong>{displayName(card, lang)}</strong>
                        <small dir="ltr">{card.id}</small>
                      </button>
                      <span className={inventory.mobileStatus}>{stockBadge(card)}</span>
                    </div>
                  </div>
                ),
              },
              { key: 'stock', label: isEn ? 'Physical Stock' : 'الرصيد الفعلي', render: (value) => <strong className={inventory.balance}>{displayCount(value)}</strong> },
              { key: 'status', label: isEn ? 'Status' : 'الحالة', render: (_, card) => stockBadge(card) },
              ...(canRequest
                ? [
                    {
                      key: 'action',
                      label: isEn ? 'Restock' : 'طلب تعبئة',
                      render: (_, card) => {
                        const added = draftItems.some((i) => i.productId === card.id);
                        return (
                          <Button size="sm" variant={added ? 'primary' : 'outline'} icon={added ? Check : Plus} onClick={() => toggleItem(card)}>
                            {added ? (isEn ? 'Selected' : 'مضاف للطلب') : (isEn ? 'Add to Request' : 'إضافة للطلب')}
                          </Button>
                        );
                      },
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </section>

      <Modal
        isOpen={isRestockModalOpen}
        onClose={closeRestockModal}
        title={isEn ? `Multi-Item Restock Request (${draftItems.length})` : `طلب تعبئة متعدد الأصناف (${draftItems.length})`}
        size="lg"
        footer={
          <div className={inventory.modalFooter}>
            <span className={inventory.modalFooterHint}>
              {isEn
                ? 'Leave quantity blank to let Stores Manager decide (not treated as zero).'
                : 'اترك خانة الكمية فارغة لترك تقدير الكمية لمدير المتاجر (لا تُعامل كصفر).'}
            </span>
            <div className={inventory.modalFooterActions}>
              <Button type="button" variant="ghost" onClick={closeRestockModal}>
                {isEn ? 'Close' : 'إغلاق'}
              </Button>
              <Button type="submit" form="multi-restock-modal-form" icon={Send} disabled={!draftItems.length}>
                {isEn ? 'Send to Stores Manager' : 'إرسال إلى مدير المتاجر'}
              </Button>
            </div>
          </div>
        }
      >
        <form id="multi-restock-modal-form" noValidate onSubmit={submitRequest} dir={isEn ? 'ltr' : 'rtl'} className={inventory.modalForm}>
          {effectiveHasQtyError && (
            <p
              id="multi-restock-qty-error"
              role="alert"
              style={{
                margin: 0,
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--color-error-bg)',
                color: 'var(--color-red)',
                fontSize: 'var(--font-size-xs)',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertTriangle size={15} aria-hidden="true" />
              <span>
                {isEn
                  ? 'Enter a whole number ≥ 1 or leave blank'
                  : 'أدخل عدداً صحيحاً أكبر من 0 أو اترك الخانة فارغة'}
              </span>
            </p>
          )}
          {draftItems.map((item) => {
            const card = cards.find((c) => c.id === item.productId);
            const currentStock =
              role === 'stores'
                ? Object.values(card?.stockByLocation || {}).reduce((a, b) => a + b, 0)
                : card?.stockByLocation?.[location] || 0;
            const isInvalid = invalidIds.has(item.productId);
            return (
              <div key={item.productId} className={inventory.modalItemRow}>
                <div className={inventory.productCell}>
                  <img src={card ? prototypePhoto(card) : ''} alt={displayName(card, lang)} />
                  <div>
                    <strong>{displayName(card, lang)}</strong>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBlockStart: '4px' }}>
                      <small dir="ltr" className={inventory.modalProductSku}>{item.productId}</small>
                      <Badge
                        text={isEn ? `Current stock: ${displayCount(currentStock)}` : `الرصيد الحالي: ${displayCount(currentStock)}`}
                        variant={currentStock === 0 ? 'danger' : currentStock <= 3 ? 'warning' : 'success'}
                      />
                    </div>
                  </div>
                </div>
                <div className={inventory.modalItemControls}>
                  <label className={inventory.modalQtyLabel}>
                    {isEn ? 'Qty' : 'الكمية'}
                    <input
                      aria-label={isEn ? `Quantity for ${displayName(card, lang)}` : `كمية ${displayName(card, lang)}`}
                      type="number"
                      min="1"
                      step="1"
                      placeholder={isEn ? 'Optional (Manager decides)' : 'اختياري (تقدير المدير)'}
                      value={item.qty}
                      aria-invalid={isInvalid}
                      aria-describedby={isInvalid ? 'multi-restock-qty-error' : undefined}
                      onChange={(e) => updateQty(item.productId, e.target.value)}
                      className={inventory.modalQtyInput}
                      style={isInvalid ? { borderColor: 'var(--color-red)' } : undefined}
                    />
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    icon={Trash2}
                    aria-label={isEn ? 'Remove' : 'حذف'}
                    onClick={() => {
                      toggleItem(card);
                      if (draftItems.length <= 1) closeRestockModal();
                    }}
                  />
                </div>
              </div>
            );
          })}
        </form>
      </Modal>
    </section>
  );
}
