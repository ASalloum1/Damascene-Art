import { useState } from 'react';
import { Package } from 'lucide-react';
import { transferQty } from './StockTransferParts.jsx';
import { storeDisplayName } from './storeDisplayName.mjs';
import styles from './transferDialogs.module.css';

export default function LocationBalances({ Button, Modal, english, loaded, balances, locations, currentLocation, allLocations }) {
  const [open, setOpen] = useState(false);
  const tx = (ar, en) => (english ? en : ar);
  const site = storeDisplayName(currentLocation, english);
  const siteNames = open && allLocations
    ? new Map(locations.map((location) => [location.id, storeDisplayName(location, english)]))
    : null;
  const qty = (value) => transferQty(value, english);

  return (
    <>
      <Button variant="outline" icon={Package} disabled={!loaded} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {tx('عرض أرصدة المواقع', 'Show location balances')}
      </Button>
      <Modal
        isOpen={open} onClose={() => setOpen(false)} title={tx('أرصدة المواقع', 'Location balances')}
        size={allLocations ? 'xl' : 'lg'} variant="approved-restock"
        dir={english ? 'ltr' : 'rtl'} closeLabel={tx('إغلاق', 'Close')}
      >
        {!allLocations ? (
          <div className={styles.site}>
            <h3>{english ? <><bdi>{site}</bdi> Stock</> : <>رصيد <bdi>{site}</bdi></>}</h3>
            <p>{tx('المتاح للبيع أو للتحويل يخصم الكمية المحجوزة.', 'Available to sell or transfer excludes the reserved quantity.')}</p>
          </div>
        ) : null}
        {!balances.length ? (
          <p>{allLocations
            ? tx('لا توجد أرصدة مسجلة.', 'No balances recorded.')
            : tx('لا توجد أرصدة مسجلة في هذا الموقع.', 'No balances recorded at this location.')}</p>
        ) : open ? (
          <div className={styles.tableWrap} tabIndex={0} role="region" aria-label={tx('الأرصدة حسب الصلاحية', 'Balances by permission')}>
            <table className={styles.balanceTable} data-all={allLocations}>
              <thead>
                <tr>
                  {allLocations ? <th scope="col">{tx('الموقع', 'Location')}</th> : null}
                  <th scope="col">{tx('المنتج', 'Product')}</th>
                  <th scope="col">{tx(allLocations ? 'فعلي' : 'الرصيد الفعلي', 'On hand')}</th>
                  <th scope="col">{tx('محجوز', 'Reserved')}</th>
                  <th scope="col">{tx('متاح', 'Available')}</th>
                </tr>
              </thead>
              <tbody>
                {balances.map((balance) => (
                  <tr key={`${balance.store_id}:${balance.product_id}`}>
                    {allLocations ? <td><bdi>{siteNames.get(balance.store_id) ?? balance.store_name}</bdi></td> : null}
                    <th scope="row"><bdi>{balance.product_name}</bdi></th>
                    <td>{qty(balance.quantity)}</td>
                    <td>{qty(balance.reserved_quantity)}</td>
                    <td><strong>{qty(balance.available_quantity)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
