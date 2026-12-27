// One account beside the list (#404): what its role may do, where it works, how to reach the person, and what can be done with it.
import { CheckCircle, CircleAlert, KeyRound, Mail, Pencil, Phone, XCircle } from 'lucide-react';
import useFocusBack from '../../../../../shared/useFocusBack.js';
import useNeighbours from '../../../../../shared/useNeighbours.js';
import { dateTimeText } from '../../../../../shared/staffDateTime.mjs';
import Badge from '../../../../../shared/ui/Badge.jsx';
import Button from '../../../../../shared/ui/Button.jsx';
import c from '../../../../../shared/ui/controls.module.css';
import { toLatinNum } from '../../../../../shared/ui/latin.mjs';
import Modal from '../../../../../shared/ui/Modal.jsx';
import RecordNav from '../../../../../shared/ui/RecordNav.jsx';
import { formatDate } from '../../../utils/formatters.js';
import { RefusalsHint } from './accountColumns.jsx';
import { ABILITIES, ROLES } from './accountText.mjs';
import s from './Accounts.module.css';

/**
 * @param {Array<{ id }>} rows — the accounts as the list shows them; ‹ and › step through them
 * @param {boolean} own — the account of whoever is reading: it is not stopped, and gets no new password, from here
 * @param {boolean} locked — a change is being saved
 * @param {boolean} suspended — a window of the page stands above it
 */
export default function AccountPanel({ user, rows, store, own, english, locked, suspended, onSelect, onClose, onEdit, onPassword, onStatus, onNavigate }) {
  const tx = (ar, en) => (english ? en : ar);
  const place = useNeighbours(rows, user.id);
  const giveBack = useFocusBack(user.id, `[data-account="${user.id}"]`);
  const active = user.statusKey === 'active';
  const customer = user.roleKey === 'customers';
  const runs = user.roleKey === 'store-manager' || user.roleKey === 'online-manager';
  const fact = (name, value) => <div><dt>{name}</dt><dd>{value}</dd></div>;

  return (
    <Modal
      isOpen variant="sheet" testId="account-panel" suspended={suspended} onClose={onClose} finalFocus={giveBack}
      lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={tx('إغلاق', 'Close')}
      title={<bdi>{user.fullName}</bdi>} subtitle={ROLES[user.roleKey]?.[Number(english)]}
      headerEnd={rows.length > 1 ? <RecordNav place={place} total={rows.length} onSelect={({ id }) => onSelect(id)} previous={tx('الحساب السابق', 'Previous account')} next={tx('الحساب التالي', 'Next account')} /> : null}
      footer={(
        <div className={s.foot}>
          <Button icon={Pencil} variant="outline" disabled={locked} onClick={() => onEdit(user)}>{tx('تعديل البيانات', 'Edit details')}</Button>
          {own ? null : (
            <>
              <Button icon={KeyRound} variant="outline" disabled={locked} onClick={() => onPassword(user)}>{tx('إعادة تعيين كلمة المرور', 'Reset password')}</Button>
              <button type="button" className={active ? c.dangerQuiet : c.ghost} disabled={locked} onClick={() => onStatus(user)}>
                {active ? <XCircle size={18} strokeWidth={1.75} aria-hidden="true" /> : <CheckCircle size={18} strokeWidth={1.75} aria-hidden="true" />}
                {active ? tx('تعطيل الحساب', 'Disable account') : tx('تفعيل الحساب', 'Enable account')}
              </button>
            </>
          )}
        </div>
      )}
    >
      <article className={s.panel} key={user.id}>
        <section>
          <p className={s.state}><Badge text={active ? tx('نشط', 'Active') : tx('معطّل', 'Disabled')} variant={active ? 'success' : 'danger'} />{active ? null : tx('لا يستطيع الدخول حتى تفعّل حسابه.', 'Cannot sign in until you enable the account.')}</p>
          {own ? (
            <p className={s.quiet}>
              {tx('هذا حسابك، فلا تستطيع تعطيله من هنا. كلمة مرورك تغيّرها من', 'This is your account, so you cannot disable it here. Change your password in')}{' '}
              <button type="button" className={s.link} onClick={() => onNavigate('profile')}>{tx('الملف الشخصي', 'Profile')}</button>
            </p>
          ) : null}
        </section>

        <section>
          <h3>{tx('ماذا يستطيع هذا الحساب', 'What this account can do')}</h3>
          <p>{ABILITIES[user.roleKey]?.[Number(english)]}</p>
          {/* A typed email searches the orders of every day. */}
          {customer ? <p><button type="button" className={s.link} onClick={() => onNavigate('orders', { tab: 'all-orders', q: user.email })}>{tx('عرض طلباته', 'See their orders')}</button></p> : null}
          {runs ? (
            user.storeId ? (
              <p className={s.runs}>
                {tx('يدير', 'Runs')}{' '}
                {user.roleKey === 'store-manager'
                  ? <button type="button" className={s.link} onClick={() => onNavigate('stores', { branch: user.storeId })}><bdi>{store}</bdi></button>
                  : <strong><bdi>{store}</bdi></strong>}
              </p>
            ) : (
              <p className={s.warns}><CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />{tx('لا يدير أي متجر الآن. اختر متجره من «تعديل البيانات».', 'Runs no store now. Choose one in “Edit details”.')}</p>
            )
          ) : null}
        </section>

        <section>
          <h3>{tx('التواصل', 'Contact')}</h3>
          <p className={s.contacts}>
            <a href={`mailto:${user.email}`}><Mail size={16} strokeWidth={1.75} aria-hidden="true" /><bdi dir="ltr">{user.email}</bdi></a>
            {user.phone ? <a href={`tel:${user.phone}`}><Phone size={16} strokeWidth={1.75} aria-hidden="true" /><bdi dir="ltr">{user.phone}</bdi></a> : null}
          </p>
        </section>

        <section>
          <dl className={s.lines}>
            {customer ? fact(<>{tx('مرات الرفض بلا عيب', 'Refusals without defect')} <RefusalsHint english={english} /></>, toLatinNum(user.noDefectRefusals)) : null}
            {fact(tx('آخر دخول', 'Last sign-in'), user.lastActive ? <time dateTime={user.lastActive}>{dateTimeText(user.lastActive, english)}</time> : tx('لم يدخل بعد', 'Never signed in'))}
            {fact(tx('تاريخ التسجيل', 'Registered'), formatDate(user.registeredAt))}
            {fact(tx('معرف المستخدم', 'User ID'), toLatinNum(user.id))}
          </dl>
        </section>
      </article>
    </Modal>
  );
}
