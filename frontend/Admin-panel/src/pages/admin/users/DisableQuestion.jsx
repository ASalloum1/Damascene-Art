import { useEffect, useState } from 'react';
import ConfirmModal from '../../../../../shared/ui/ConfirmModal.jsx';
import { fetchUserDisableImpact } from '../../../api/adminApi.js';
import { disableLines, waitingWork } from './accountText.mjs';
import s from './Accounts.module.css';

const NAMED = 8;

/**
 * The question before accounts are stopped: what ends at once, and what stays waiting without the person.
 *
 * @param {Array<object>} users — one or more; only for one of them the server is asked what is open now
 * @param {boolean} ownLeftOut — the reader's own account was chosen too, and stays as it is
 */
export default function DisableQuestion({ users, storeOf, ownLeftOut, english, loading, onConfirm, onClose }) {
  const tx = (ar, en) => (english ? en : ar);
  const single = users.length === 1 ? users[0] : null;
  const [impact, setImpact] = useState(null);
  const id = single?.id;

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    fetchUserDisableImpact(id, { signal: controller.signal })
      .then((result) => setImpact(result.impact))
      .catch((error) => {
        // The general sentences stay true without the numbers.
        if (!controller.signal.aborted) console.error('DisableQuestion: impact failed', { userId: id, status: error?.status, message: error?.message });
      });
    return () => controller.abort();
  }, [id]);

  const waiting = single ? waitingWork(single, impact) : [];
  return (
    <ConfirmModal
      isOpen onClose={onClose} onConfirm={onConfirm} loading={loading} focusCancel size="md"
      title={single ? <>{tx('تعطيل حساب', 'Disable the account of')} <bdi>{single.fullName}</bdi></> : tx(`تعطيل الحسابات المختارة (${users.length})`, `Disable the chosen accounts (${users.length})`)}
      message={single ? tx('هذا ما يحدث في الحال، ولا يُحذف أي شيء:', 'This happens at once, and nothing is deleted:') : tx('يُسجَّل خروج أصحابها من كل جهاز في الحال، ولا يستطيعون الدخول حتى تفعّلها من جديد. لا يُحذف أي شيء.', 'Their owners are signed out of every device at once, and cannot sign in until you enable them again. Nothing is deleted.')}
      confirmLabel={single ? tx('تعطيل الحساب', 'Disable account') : tx('تعطيل الحسابات', 'Disable accounts')} cancelLabel={tx('تراجع', 'Keep as is')}
    >
      <ul className={s.effects}>
        {single
          ? disableLines(single, impact, storeOf(single), english).map((line) => <li key={line}>{line}</li>)
          : users.slice(0, NAMED).map((user) => <li key={user.id}><bdi>{user.fullName}</bdi></li>)}
        {users.length > NAMED ? <li>{tx(`وغيرها: ${users.length - NAMED}`, `and ${users.length - NAMED} more`)}</li> : null}
      </ul>
      {waiting.length ? (
        <p className={s.waiting}>
          {tx('ينتظره هناك الآن:', 'Waiting for them there now:')}{' '}
          {waiting.map(({ key, total, ar, en }, index) => <span key={key}>{index ? tx('، ', ', ') : ''}{tx(ar, en)} <strong>({total})</strong></span>)}
        </p>
      ) : null}
      {ownLeftOut ? <p>{tx('حسابك أنت لا يُعطَّل من هنا، فيبقى نشطاً.', 'Your own account cannot be disabled here and stays active.')}</p> : null}
    </ConfirmModal>
  );
}
