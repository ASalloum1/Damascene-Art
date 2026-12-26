// One refill request beside its list, for the one who decides and for the one who asked (#86, #130, #404). `children`
// are its products; the stores manager's bring the comparison and the decisions with them.
import { useState } from 'react';
import { requestDateText } from './productRequestLabels.js';
import { needsDecision, requestProgress } from './requestModel.mjs';
import { requestStateBadge, waitingFor } from './requestWords.mjs';
import { storeDisplayName } from './storeDisplayName.mjs';
import useNeighbours from './useNeighbours.js';
import Badge from './ui/Badge.jsx';
import Modal from './ui/Modal.jsx';
import RecordNav from './ui/RecordNav.jsx';
import './approvedRestockTheme.css';
import styles from './restockLine.module.css';

/**
 * @param {Array} list — the refill requests it was opened from; ‹ and › step through them
 * @param {boolean} readOnly — the reader asked and does not decide
 */
export default function RestockPanel({ request, list, english, readOnly = false, fallbackStoreName = '', onSelect, onClose, children }) {
  const tx = (ar, en) => (english ? en : ar);
  const place = useNeighbours(list, request.id);
  const { state, done, total } = requestProgress(request);
  const mine = !readOnly && needsDecision(request);
  const waits = mine ? tx('بانتظارك', 'Waiting for you') : waitingFor(request, state, english);
  // The focus goes back to what opened the panel, and after ‹ or › to the request's own row.
  const [opened] = useState(() => ({ id: request.id, by: document.activeElement }));
  const giveBack = () => (opened.id === request.id && opened.by !== document.body && opened.by?.isConnected
    ? opened.by
    : document.querySelector(`[data-request="${request.id}"], [data-request^="${request.id}:"]`) ?? true);

  return (
    <Modal
      isOpen variant="sheet" testId="restock-panel" onClose={onClose} finalFocus={giveBack}
      lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={tx('إغلاق', 'Close')}
      title={<>{tx('طلب التعبئة', 'Restock Request')} <bdi dir="ltr">{request.number}</bdi></>}
      subtitle={<><bdi>{storeDisplayName(request.store, english) || fallbackStoreName}</bdi> · {requestDateText(request, english)}</>}
      headerEnd={list.length > 1 ? (
        <RecordNav place={place} total={list.length} onSelect={onSelect} previous={tx('الطلب السابق', 'Previous request')} next={tx('الطلب التالي', 'Next request')} />
      ) : null}
    >
      <div key={request.id} className={styles.review}>
        {/* A request for one product has the state of that product, which stands beside its name. */}
        <div className={styles.lead}>
          {total > 1 ? <Badge {...requestStateBadge(request, state, english)} /> : null}
          {waits ? <span data-mine={mine || undefined}>{waits}</span> : null}
          {done > 0 && done < total ? <span>{tx(`انتهى ${done} من ${total}`, `${done} of ${total} done`)}</span> : null}
        </div>
        <div className={styles.lines}>{children}</div>
      </div>
    </Modal>
  );
}
