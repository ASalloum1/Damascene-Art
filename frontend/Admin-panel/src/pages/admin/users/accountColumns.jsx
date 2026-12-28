import { CircleAlert } from 'lucide-react';
import { ageOf } from '../../../../../shared/home/homeModel.mjs';
import { dateTimeText } from '../../../../../shared/staffDateTime.mjs';
import Badge from '../../../../../shared/ui/Badge.jsx';
import Hint from '../../../../../shared/ui/Hint.jsx';
import { toLatinNum } from '../../../../../shared/ui/latin.mjs';
import { formatDate } from '../../../utils/formatters.js';
import { ROLES } from './accountText.mjs';
import s from './Accounts.module.css';

/**
 * The columns of the team's list or of the customers' list.
 *
 * On a phone `Accounts.module.css` places the cells by their order here, after the box that chooses the row.
 *
 * @param {number|null} now — when the list was read
 */
export function accountColumns({ team, english, now, statuses, storeOf, isOwn, menuOf, onOpen }) {
  const tx = (ar, en) => (english ? en : ar);
  const lang = english ? 'en' : 'ar';
  const none = <span className={s.quiet}>—</span>;

  const person = {
    key: 'user', label: team ? tx('المستخدم', 'User') : tx('العميل', 'Customer'), width: team ? '28%' : '30%',
    render: (_, user) => (
      <div className={s.person}>
        <span className={s.initials} aria-hidden="true">{user.firstName[0]}{user.lastName[0]}</span>
        <div>
          <button type="button" className={s.name} data-account={user.id} aria-haspopup="dialog" onClick={() => onOpen(user.id)}>
            <bdi>{user.fullName}</bdi>{isOwn(user) ? <span className={s.quiet}> {tx('(أنت)', '(you)')}</span> : null}
          </button>
          <small><bdi dir="ltr">{user.email}</bdi></small>
        </div>
      </div>
    ),
  };
  const phone = { key: 'phone', label: tx('الهاتف', 'Phone'), render: (value) => (value ? <bdi dir="ltr">{value}</bdi> : none) };
  const lastSignIn = {
    key: 'lastActive', label: tx('آخر دخول', 'Last sign-in'), sortable: !team,
    render: (value) => (value
      ? <time dateTime={value} title={dateTimeText(value, english)}>{ageOf(value, now, lang)?.text}</time>
      : <span className={s.quiet}>{tx('لم يدخل بعد', 'Never signed in')}</span>),
  };
  const status = {
    key: 'statusKey', label: tx('الحالة', 'Status'),
    render: (value) => <Badge text={statuses.find((item) => item.value === value)?.label} variant={value === 'active' ? 'success' : 'danger'} />,
  };
  const menu = { key: 'actions', label: tx('الإجراءات', 'Actions'), hideLabel: true, edge: true, render: (_, user) => menuOf(user) };

  if (team) {
    return [
      person,
      { key: 'roleKey', label: tx('الدور', 'Role'), render: (role) => ROLES[role]?.[Number(english)] },
      {
        key: 'store', label: tx('المتجر', 'Store'),
        render: (_, user) => {
          if (user.roleKey === 'admin') return <span className={s.quiet}>{tx('كل المتاجر', 'All stores')}</span>;
          return user.storeId ? <bdi>{storeOf(user)}</bdi> : <span className={s.warns}><CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />{tx('بلا متجر', 'No store')}</span>;
        },
      },
      phone, lastSignIn, status, menu,
    ];
  }
  return [
    person, phone,
    { key: 'registeredAt', label: tx('تاريخ التسجيل', 'Registered'), sortable: true, render: (value) => formatDate(value) },
    lastSignIn,
    {
      key: 'noDefectRefusals', sortable: true, end: true,
      label: tx('مرات الرفض بلا عيب', 'Refusals without defect'),
      // A phone has no heading over it, so the words stand beside the number there.
      render: (count) => (count
        ? <span data-refused><span className={s.word}>{tx('مرات الرفض بلا عيب: ', 'Refusals without defect: ')}</span>{toLatinNum(count)}</span>
        : <span className={s.quiet}>0</span>),
    },
    status, menu,
  ];
}

/** What the refusals count, for the panel, where there is room to say it. */
export function RefusalsHint({ english }) {
  return (
    <Hint label={english ? 'What the refusals count' : 'ماذا تعدّ مرات الرفض'}>
      {english ? 'Orders this customer refused at delivery although nothing was wrong with them.' : 'طلبات رفض هذا العميل استلامها عند التوصيل من دون عيب فيها.'}
    </Hint>
  );
}
