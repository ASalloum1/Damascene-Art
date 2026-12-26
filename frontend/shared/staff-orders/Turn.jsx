import { Hand, Hourglass, PackageOpen } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { turnOf } from './turn.js';

/** «دورك: …» or «الدور على فلان: …»: the first thing an opened order says. */
export default function Turn({ order, role }) {
  const { t, Button, openTab } = useDesk();
  const turn = turnOf(t, order, role);
  if (!turn) return null;
  const Icon = turn.mine ? Hand : Hourglass;
  return (
    <p className="order-turn" data-mine={turn.mine}>
      <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
      <span>
        <strong>
          {turn.mine ? t('دورك', 'Your turn') : <>{t('الدور على', 'Waiting for')} <bdi>{turn.who}</bdi></>}
          {': '}
        </strong>
        {turn.act}.
        {turn.also.length ? <> {t('وما زال يجهّز:', 'Still preparing:')} <bdi>{turn.also.join(t('، ', ', '))}</bdi>.</> : null}
      </span>
      {turn.parcel ? (
        <Button variant="outline" size="sm" icon={PackageOpen} onClick={() => openTab('returns', { section: 'parcels', open: String(turn.parcel) })}>
          {t('استلام وفحص', 'Receive and inspect')}
        </Button>
      ) : null}
    </p>
  );
}
