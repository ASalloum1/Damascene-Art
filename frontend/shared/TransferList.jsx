// Shared list structure from StockTransfersPrototype (#86, 24c50983).
// The pages supply their own role-specific alerts and actions.
import { Children } from 'react';
import { Plus, Truck } from 'lucide-react';
import LocationBalances from './LocationBalances.jsx';
import StockLoadState from './StockLoadState.jsx';
import t from './stockTransfers.module.css';

export default function TransferList({
  headingId, english, allLocations = false, online = false, Button, EmptyState,
  Modal, balances, locations, currentLocation, loaded, error, onRetry, onCreate, canCreate, beforeTools, children,
}) {
  const tx = (ar, en) => (english ? en : ar);
  const scopeText = allLocations
    ? tx('مدير المتاجر يشوف كل المواقع.', 'Stores Manager sees all locations.')
    : online
      ? tx('تظهر التحويلات التي تمس مخزون الأونلاين، مع اسم الوجهة من دون كشف رصيدها.', 'Transfers that touch online stock show the destination name without exposing its stock.')
      : tx('الوارد والصادر بيعرضوا اسم الوجهة من دون كشف رصيدها.', 'Incoming and outgoing rows show destination name without exposing its stock.');

  return (
    <>
      <header className={t.heading}>
        <div>
          <h2 id={headingId}>{tx('تحويلات البضاعة', 'Stock Transfers')}</h2>
          <p>{tx('كل حركة إلها منشئ، ومرسل فعلي، ومستلم فعلي. الرصيد بيتغيّر بعد العدّ.', 'Every movement tracks creator, actual sender, and counted receiver. Stock changes only after count.')}</p>
        </div>
      </header>
      <StockLoadState transfers loaded={loaded} error={error} onRetry={onRetry} english={english} Button={Button} />
      {beforeTools}
      <div className={t.tools}>
        <div>
          <h3>{tx('التحويلات', 'Transfers')}</h3>
          <p>{scopeText}</p>
        </div>
        <LocationBalances
          Button={Button} Modal={Modal} english={english} loaded={loaded} allLocations={allLocations}
          balances={balances} locations={locations} currentLocation={currentLocation}
        />
        <button className={t.openTransfer} type="button" onClick={onCreate} disabled={!canCreate}>
          <Plus size={17} aria-hidden="true" />
          {tx('نقل بضاعة', 'Transfer Stock')}
        </button>
      </div>
      {Children.count(children) ? (
        <div className={t.journeyList}>{children}</div>
      ) : loaded && !error ? (
        <EmptyState
          icon={Truck}
          title={tx('لا توجد تحويلات بعد', 'No transfers yet')}
          description={tx('أنشئ تحويلًا جديدًا لمتابعة الإرسال والاستلام من هذه الصفحة.', 'Create a transfer to follow dispatch and receipt from this page.')}
        />
      ) : null}
    </>
  );
}
