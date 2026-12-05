import { useEffect, useState } from 'react';
import { AlertTriangle, Save, Warehouse } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  describeApiError,
  fetchWarehouseAllowances,
  updateWarehouseAllowance,
} from '../../api/adminApi.js';
import { toArabicNum } from '../../utils/formatters.js';
import styles from './WarehouseAllowances.module.css';

export default function WarehouseAllowancesPage() {
  const { showToast } = useToast();
  const [products, setProducts] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    fetchWarehouseAllowances({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setProducts(data?.products || []);
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('WarehouseAllowancesPage: failed to load warehouse balances', {
          status: error?.status,
          message: error?.message,
        });
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  function updateDraft(productId, value) {
    setDrafts((current) => ({ ...current, [productId]: value }));
    setErrors((current) => ({ ...current, [productId]: '' }));
  }

  async function saveGrant(product) {
    const quantity = Number(drafts[product.id] ?? product.granted_quantity);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > product.warehouse_quantity) {
      setErrors((current) => ({
        ...current,
        [product.id]: `المنحة من ٠ إلى ${toArabicNum(product.warehouse_quantity)} قطعة.`,
      }));
      return;
    }

    setSavingId(product.id);
    setErrors((current) => ({ ...current, [product.id]: '' }));
    try {
      const result = await updateWarehouseAllowance(product.id, quantity);
      setProducts((current) => current.map((item) => (
        item.id === product.id
          ? { ...item, ...result.allowance }
          : item
      )));
      setDrafts((current) => ({ ...current, [product.id]: String(result.allowance.granted_quantity) }));
      showToast({ message: `تم تحديث منحة ${product.name}`, type: 'success' });
    } catch (error) {
      console.error(`WarehouseAllowancesPage.saveGrant: failed for product ${product.id}`, {
        status: error?.status,
        message: error?.message,
      });
      if (error?.status === 422) {
        setErrors((current) => ({
          ...current,
          [product.id]: 'المنحة تتجاوز رصيد المستودع أو تقل عن الكمية المستهلكة.',
        }));
      } else {
        showToast({ message: describeApiError(error, 'تعذّر حفظ المنحة'), type: 'error' });
      }
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <div className={styles.icon} aria-hidden="true"><Warehouse size={26} /></div>
          <div>
            <h2>منح مخزون المستودع</h2>
            <p>حدّد الكمية التي يمكن للمتجر الإلكتروني عرضها للبيع من رصيد المستودع.</p>
          </div>
        </div>
      </header>

      {loadError ? (
        <div className={styles.error} role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          {describeApiError(loadError, 'تعذّر تحميل أرصدة المستودع. أعد المحاولة.')}
        </div>
      ) : null}

      <section className={styles.tableCard} aria-label="أرصدة ومنح المستودع">
        {loading ? (
          <div className={styles.state} role="status">جاري تحميل أرصدة المستودع...</div>
        ) : products.length === 0 ? (
          <EmptyState
            icon={Warehouse}
            title="لا توجد أرصدة في المستودع"
            description="ستظهر المنتجات هنا عند تسجيل كميات للمستودع."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">المنتج</th>
                  <th scope="col">رصيد المستودع</th>
                  <th scope="col">الكمية الممنوحة</th>
                  <th scope="col">المتبقي من المنحة</th>
                  <th scope="col">الإجراء</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <th scope="row">{product.name}</th>
                    <td>{toArabicNum(product.warehouse_quantity)}</td>
                    <td>
                      <label className={styles.visuallyHidden} htmlFor={`grant-${product.id}`}>
                        منحة {product.name}
                      </label>
                      <input
                        id={`grant-${product.id}`}
                        className={styles.quantityInput}
                        type="number"
                        inputMode="numeric"
                        min="0"
                        max={product.warehouse_quantity}
                        value={drafts[product.id] ?? product.granted_quantity}
                        onChange={(event) => updateDraft(product.id, event.target.value)}
                        aria-invalid={Boolean(errors[product.id])}
                        aria-describedby={errors[product.id] ? `grant-error-${product.id}` : undefined}
                      />
                      {errors[product.id] ? (
                        <span id={`grant-error-${product.id}`} className={styles.rowError} role="alert">
                          {errors[product.id]}
                        </span>
                      ) : null}
                    </td>
                    <td>{toArabicNum(product.remaining_quantity)}</td>
                    <td>
                      <Button
                        size="sm"
                        icon={Save}
                        loading={savingId === product.id}
                        disabled={savingId !== null && savingId !== product.id}
                        onClick={() => saveGrant(product)}
                        aria-label={`حفظ منحة ${product.name}`}
                      >
                        حفظ
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
