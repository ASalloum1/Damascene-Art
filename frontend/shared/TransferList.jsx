// Shared list structure from StockTransfersPrototype (#86, 24c50983).
// The pages supply their own role-specific alerts and actions.
import { Children } from 'react';
import { Plus, Truck } from 'lucide-react';
import LocationBalances from './LocationBalances.jsx';
import { HubActions } from './ProductsHubChrome.jsx';
import StockLoadState from './StockLoadState.jsx';
import Hint from './ui/Hint.jsx';
import t from './stockTransfers.module.css';

export default function TransferList({
  headingId, english, allLocations = false, online = false, Button, EmptyState,
  Modal, balances, locations, currentLocation, loaded, error, onRetry, onCreate, canCreate, beforeTools, children,
}) {
  const tx = (ar, en) => (english ? en : ar);
  const scopeText = allLocations
    ? tx('يرى مدير المتاجر كل المواقع.', 'Stores Manager sees all locations.')
    : online
      ? tx('تظهر التحويلات التي تمس مخزون الأونلاين، مع اسم الوجهة من دون كشف رصيدها.', 'Transfers that touch online stock show the destination name without exposing its stock.')
      : tx('يعرض الوارد والصادر اسم الوجهة من دون كشف رصيدها.', 'Incoming and outgoing rows show destination name without exposing its stock.');

  return (
    <>
      <h2 id={headingId} className="visually-hidden">{tx('تحويلات البضاعة', 'Stock Transfers')}</h2>
      <HubActions>
        <Hint>
          {tx('لكل حركة منشئ، ومرسل فعلي، ومستلم فعلي. يتغيّر الرصيد بعد العدّ.', 'Every movement tracks creator, actual sender, and counted receiver. Stock changes only after count.')}
          <br />{scopeText}
        </Hint>
        <LocationBalances
          Button={Button} Modal={Modal} english={english} loaded={loaded} allLocations={allLocations}
          balances={balances} locations={locations} currentLocation={currentLocation}
        />
        <Button icon={Plus} onClick={onCreate} disabled={!canCreate}>{tx('نقل بضاعة', 'Transfer Stock')}</Button>
      </HubActions>
      <StockLoadState transfers loaded={loaded} error={error} onRetry={onRetry} english={english} />
      {beforeTools}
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
