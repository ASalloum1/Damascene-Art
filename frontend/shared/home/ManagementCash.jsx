import { ArrowDownToLine, ArrowUpFromLine, BarChart2, PlusCircle } from 'lucide-react';
import { formatMoney, toCents } from '../dailyWorkbenchHelpers.mjs';
import LoadFailure from '../LoadFailure.jsx';
import SendIcon from '../SendIcon.jsx';
import ActionMenu from '../ui/ActionMenu.jsx';
import Hint from '../ui/Hint.jsx';
import { centsText } from './homeModel.mjs';
import { useHome } from './homeContext.js';
import s from './Home.module.css';

/** The management's own cash: its figure, what moved today, and its actions behind one button. */
export default function ManagementCash({ treasury, error, onRetry, actions }) {
  const { t } = useHome();
  if (!treasury) {
    return error ? (
      <div className={s.figure} data-testid="management-treasury-rail-card">
        <LoadFailure inPanel compact title={t('تعذّر تحميل خزينة الإدارة', 'The management treasury could not be loaded')} cause={error} onRetry={onRetry} />
      </div>
    ) : null;
  }
  const today = treasury.today || {};
  const came = toCents(today.opening_balance) + toCents(today.incoming_amount);
  const went = toCents(today.outgoing_amount);
  return (
    <div className={s.figure} data-testid="management-treasury-rail-card">
      <div className={s.figureTop}>
        <h2 className={s.figureName}>{t('خزينة الإدارة', 'Management treasury')}</h2>
        <Hint label={t('خزينة الإدارة', 'Management treasury')}>
          {t('نقد الإدارة وحده، منفصل عن نقد المتاجر. لا يراه مديرو المتاجر ولا مدير المتجر الإلكتروني.', 'The management’s own cash, apart from the stores’ cash. Store managers and the online manager do not see it.')}
        </Hint>
        {actions ? (
          <span className={s.figureMenu}>
            <ActionMenu label={t('إجراءات خزينة الإدارة', 'Management treasury actions')} actions={[
              { label: t('صرف', 'Spend'), icon: ArrowUpFromLine, onClick: () => actions.openOperation('spending') },
              { label: t('سحب نقد من متجر', 'Withdraw from a store'), icon: ArrowDownToLine, onClick: () => actions.withdrawSite(null) },
              { label: t('تغذية متجر', 'Fund a store'), icon: SendIcon, onClick: () => actions.openOperation('funding') },
              { label: t('إيداع مباشر', 'Direct deposit'), icon: PlusCircle, onClick: () => actions.openOperation('deposit') },
              { label: t('فتح السجل', 'Open the ledger'), icon: BarChart2, onClick: actions.openLedger },
            ]} />
          </span>
        ) : null}
      </div>
      <p className={s.keySmall} data-testid="mgmt-treasury-balance"><bdi dir="ltr">{formatMoney(treasury.balance)}</bdi></p>
      <p className={s.note}>
        {t('أول اليوم مع الوارد', 'Opening and in')} <bdi dir="ltr" data-testid="mgmt-treasury-opening-in">{centsText(came)}</bdi>
        {t('، صُرف', ', out')} <bdi dir="ltr" data-testid="mgmt-treasury-out">{went > 0 ? '−' : ''}{centsText(went)}</bdi>
      </p>
    </div>
  );
}
