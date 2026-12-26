import { useState } from 'react';
import { MapPin, Package, Search } from 'lucide-react';
import { productCode } from './productCode.mjs';
import StockSearch from './StockSearch.jsx';
import { transferQty } from './StockTransferParts.jsx';
import { storeDisplayName } from './storeDisplayName.mjs';
import inventory from './inventoryTable.module.css';
import table from './ui/table.module.css';
import styles from './transferDialogs.module.css';

export default function LocationBalances({ Button, Modal, english, loaded, balances, locations, currentLocation, allLocations }) {
  const [open, setOpen] = useState(false);
  const tx = (ar, en) => (english ? en : ar);
  const site = storeDisplayName(currentLocation, english);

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
        <div className={styles.site}>
          <MapPin size={20} aria-hidden="true" />
          <div>
            <h3>{allLocations
              ? tx('جميع المواقع', 'All locations')
              : english ? <><bdi>{site}</bdi> Stock</> : <>رصيد <bdi>{site}</bdi></>}</h3>
            <p>{tx('المتاح للبيع أو للتحويل يخصم الكمية المحجوزة.', 'Available to sell or transfer excludes the reserved quantity.')}</p>
          </div>
        </div>
        {!balances.length ? (
          <div className={inventory.empty} role="status">
            <Package size={28} aria-hidden="true" />
            {allLocations
              ? tx('لا توجد أرصدة مسجلة.', 'No balances recorded.')
              : tx('لا توجد أرصدة مسجلة في هذا الموقع.', 'No balances recorded at this location.')}
          </div>
        ) : (
          <BalanceTable balances={balances} locations={locations} site={site} allLocations={allLocations} english={english} />
        )}
      </Modal>
    </>
  );
}

function BalanceTable({ balances, locations, site, allLocations, english }) {
  const [search, setSearch] = useState('');
  const tx = (ar, en) => (english ? en : ar);
  const qty = (value) => transferQty(value, english);
  const siteNames = allLocations
    ? new Map(locations.map((location) => [location.id, storeDisplayName(location, english)]))
    : null;
  const locationName = (row) => siteNames?.get(row.store_id) ?? (site || row.store_name);
  const query = search.trim().toLowerCase();
  const rows = query ? balances.filter((row) =>
    [row.product_name, `QR-${productCode(row.product_id)}`, locationName(row), row.store_name]
      .some((value) => value?.toLowerCase().includes(query))
  ) : balances;

  return (
    <>
      <div className={styles.search}>
        <StockSearch
          value={search} onChange={setSearch} label={tx('بحث في أرصدة المواقع', 'Search location balances')}
          placeholder={tx('المنتج أو الكود أو الموقع', 'Product, code or location')}
          clearLabel={tx('مسح البحث', 'Clear search')}
        />
      </div>
      {rows.length ? (
        <div className={`${styles.scrollRegion} ${styles.balances}`} tabIndex={0} role="region" aria-label={tx('الأرصدة حسب الصلاحية', 'Balances by permission')}>
          <table className={styles.balanceTable} data-all={allLocations}>
            <thead>
              <tr>
                {allLocations ? <th scope="col">{tx('الموقع', 'Location')}</th> : null}
                <th scope="col">{tx('المنتج', 'Product')}</th>
                <th scope="col" className={table.end}>{tx(allLocations ? 'فعلي' : 'الرصيد الفعلي', 'On hand')}</th>
                <th scope="col" className={table.end}>{tx('محجوز', 'Reserved')}</th>
                <th scope="col" className={table.end}>{tx('متاح', 'Available')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((balance) => (
                <tr key={`${balance.store_id}:${balance.product_id}`}>
                  {allLocations ? <td><bdi>{locationName(balance)}</bdi></td> : null}
                  <th scope="row">
                    <span><bdi>{balance.product_name}</bdi></span>
                    <small><bdi dir="ltr">{productCode(balance.product_id)}</bdi></small>
                  </th>
                  <td className={table.end}>{qty(balance.quantity)}</td>
                  <td className={table.end}>{qty(balance.reserved_quantity)}</td>
                  <td className={table.end}><strong>{qty(balance.available_quantity)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={inventory.empty} role="status">
          <Search size={28} aria-hidden="true" />
          {tx('لا توجد أرصدة مطابقة للبحث', 'No balances match your search')}
        </div>
      )}
    </>
  );
}
