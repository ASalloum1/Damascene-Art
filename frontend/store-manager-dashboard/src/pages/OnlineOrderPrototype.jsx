// Throwaway: original A–C plus a second comparison round D–F. Memory only.
import { useRef, useState } from 'react';
import { Package, Truck, CheckCircle2, MapPin } from 'lucide-react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { useGSAP } from '@gsap/react';
import './OnlineOrderPrototype.css';

gsap.registerPlugin(useGSAP, Flip);

const labels = { reserved: 'محجوز في المصدر', transit: 'بالطريق إلى الأونلاين', received: 'مستلم لدى الأونلاين', shortage: 'نقص قيد التحقق' };
const roles = { online: 'مدير الأونلاين', branch: 'مدير الميدان', warehouse: 'مدير المتاجر (المستودع)' };
const initial = () => [
  { id: 'box', name: 'صندوق موزاييك', source: 'الميدان', quantity: 1, status: 'received' },
  { id: 'tray', name: 'صينية نحاسية', source: 'المستودع', quantity: 1, status: 'transit' },
];

export default function OnlineOrderPrototype() {
  const [role, setRole] = useState('online');
  const [items, setItems] = useState(initial);
  const [packed, setPacked] = useState(false);
  const [shipped, setShipped] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [destinations, setDestinations] = useState({});
  const [motion, setMotion] = useState(true);
  const root = useRef(null);
  const flipState = useRef(null);
  const online = role === 'online';
  const visible = online ? items : items.filter(i => i.id === (role === 'branch' ? 'box' : 'tray'));
  const received = items.filter(i => i.status === 'received').length;
  const ready = received === items.length;
  const custody = items.map(i => `${i.id}:${i.status}:${i.source}`).join('|');
  useGSAP(() => {
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      if (!motion) return;
      gsap.from('.op-presentation', { y: 14, autoAlpha: 0.65, duration: 0.4, ease: 'expo.out' });
    });
    return () => media.revert();
  }, { scope: root, dependencies: [role, motion], revertOnUpdate: true });
  useGSAP(() => {
    const state = flipState.current;
    flipState.current = null;
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      if (!motion) return;
      if (state) Flip.from(state, { targets: root.current.querySelectorAll('.op-presentation [data-flip-id]'), duration: 0.65, ease: 'power3.inOut', absolute: true, fade: true });
      else {
        const targets = root.current.querySelectorAll('.op-presentation .op-item-status');
        if (targets.length) gsap.from(targets, { y: 6, autoAlpha: 0.6, duration: 0.35, ease: 'expo.out' });
      }
    });
    return () => media.revert();
  }, { scope: root, dependencies: [custody, motion], revertOnUpdate: true });
  const log = text => setMessages(m => [...m, `${roles[role]}: ${text}`]);
  const update = (id, status) => {
    if (motion) flipState.current = Flip.getState(root.current.querySelectorAll('.op-presentation [data-flip-id]'));
    setItems(all => all.map(i => i.id === id ? { ...i, status } : i));
    setPacked(false); log(`${items.find(i => i.id === id).name}: ${labels[status]}`);
  };
  const reset = (start) => { setItems(start); setPacked(false); setShipped(false); setCancelled(false); setMessages([]); setDestinations({}); };
  const actions = i => <div className="op-actions">
    {!cancelled && !shipped && online && i.status === 'transit' && <button onClick={() => update(i.id, 'received')}>تأكيد الاستلام بعد العدّ</button>}
    {!cancelled && !shipped && !online && i.status === 'reserved' && <><button onClick={() => update(i.id, 'transit')}>تأكيد التسليم للنقل</button><button className="op-secondary" onClick={() => update(i.id, 'shortage')}>تبليغ نقص</button></>}
    {!cancelled && online && i.status === 'shortage' && <div><p>المصدر المقترح: فرع باب شرقي، قطعة متاحة (تجريبي). تبقى الكمية الأصلية خارج المتاح حتى التحقق.</p><button onClick={() => { setItems(all => all.map(x => x.id === i.id ? { ...x, source: 'باب شرقي', status: 'reserved' } : x)); log('تم التحقق من التوفر واعتماد باب شرقي'); }}>تحققت من التوفر، اعتماد البديل</button></div>}
  </div>;
  const summary = cancelled ? 'أُلغي الطلب، متابعة حيازة القطع مستمرة' : !online ? visible[0].status === 'received' ? 'أكّد الأونلاين استلام حصّتك' : 'تابع حصّتك فقط من هذا الطلب' : shipped ? 'سُلّم طرد واحد فعليًا للشحن' : ready ? packed ? 'طرد واحد جاهز للتسليم للشحن' : 'اكتمل الاستلام، بانتظار التغليف' : `الشحن ينتظر ${items.filter(i => i.status !== 'received').map(i => i.name).join(' و')}`;
  return <div className="op op-polished" dir="rtl" ref={root}>
    <header className="op-top"><strong>الفن الدمشقي</strong><span>مساحة تجربة الطلب الإلكتروني</span><span>نموذج مؤقت، بيانات وهمية</span></header>
    <div className="op-workspace">
      <aside className="op-controls"><h2>جرّب نفس الطلب</h2><label htmlFor="role">أنت تشاهد بصفتك</label><select id="role" value={role} onChange={e => setRole(e.target.value)}>{Object.entries(roles).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select>
        <label className="op-motion"><input type="checkbox" checked={motion} onChange={e => setMotion(e.target.checked)}/> تفعيل الحركة الهادئة</label>
        <h3>مشاهد جاهزة</h3><button className="op-secondary" onClick={() => reset(initial())}>وصل الصندوق، الصينية بالطريق</button><button className="op-secondary" onClick={() => reset(initial().map(i => ({ ...i, status: 'reserved' })))}>ابدأ من تجهيز المصدرين</button><button className="op-secondary" onClick={() => reset(initial().map(i => ({ ...i, status: 'received' })))}>استُلمت القطعتان</button>
        <p>تبديل الدور أو العرض يحافظ على الحالة. المشاهد الجاهزة تبدأ تجربة جديدة.</p><p>السؤال: أي عرض يوضّح الحيازة وسبب تأخير الشحن أسرع؟</p>
      </aside>
      <main className="op-main">
        <div className="op-order-context"><span>الطلبات الإلكترونية</span><span aria-hidden="true">/</span><span>متابعة التجميع</span><span className="op-order-reference">DA-1042</span></div>
        <div className="op-heading"><div><h1>{online ? 'تفاصيل الطلب' : 'مهمة تجهيز'} <bdi>#DA-1042</bdi></h1><p>{online ? 'طلب واحد، مصدران، شحنة واحدة' : `الجهة المكلّفة: ${role === 'branch' ? 'الميدان' : 'المستودع'}، التسليم إلى الأونلاين`}</p></div><Package size={34} /></div>
        {online && <section className="op-customer"><strong>الزبونة: سارة أحمد</strong><span>دمشق، أبو رمانة</span><span>٠٩٣٠ ٠٠٠ ٠٠٠ (وهمي)</span><span>الإجمالي: ٧٥٠٬٠٠٠ ل.س، دون تعرفة شحن معتمدة</span></section>}
        <section className="op-status" role="status"><Truck size={25}/><div><h2>{summary}</h2><p>{online ? `المستلم بعد العدّ: ${received} من ٢. لا تُشحن القطع منفردة.` : 'بيانات الزبون والأسعار وبقية الطلب غير معروضة في هذه المهمة.'}</p></div></section>
        <div className="op-presentation">
        <section className="op-journey"><div className="op-journey-heading"><h2>من المصدر إلى التجميع</h2><span>{online ? `${received} من ٢ مستلمة` : 'متابعة حصّتك'}</span></div>{visible.map(i => <article key={i.id} aria-label={`مسار ${i.name}`} data-custody={i.status}>
          <header className="op-piece-heading"><div className="op-piece-icon"><Package size={26}/></div><div><h3>{i.name}</h3><p>من {i.source}<span>الكمية: {i.quantity}</span></p></div><span className="op-custody-tag">{i.status === 'received' ? <CheckCircle2 size={16}/> : i.status === 'transit' ? <Truck size={16}/> : <MapPin size={16}/>} {labels[i.status]}</span></header>
          <div className="op-track" style={{ '--route-progress': i.status === 'received' ? 1 : i.status === 'transit' ? 0.5 : 0 }}>{['reserved', 'transit', 'received'].map((s, n) => {
          const current = i.status === 'shortage' ? 'reserved' : i.status;
          const complete = ['reserved', 'transit', 'received'].indexOf(current) > n;
          return <div key={s} aria-current={current === s ? 'step' : undefined} className={['reserved', 'transit', 'received'].indexOf(current) >= n ? 'op-complete' : ''}>
            <div className="op-marker-slot">{current === s ? <span className="op-location-marker" data-flip-id={`journey-${i.id}`} aria-label={`الموقع الحالي: ${labels[i.status]}`}><Package size={18}/><span>هنا الآن</span></span> : <span className={`op-stop-icon${complete ? ' op-stop-done' : ''}`}>{complete ? <CheckCircle2 size={21}/> : n === 1 ? <Truck size={21}/> : <Package size={21}/>}</span>}</div>
            <div className="op-stop-label"><strong>{n === 0 ? i.source : n === 1 ? 'النقل' : 'الأونلاين'}</strong><span>{labels[s]}</span></div>
          </div>;
        })}</div><footer className="op-piece-footer"><p className="op-item-status">{i.status === 'received' ? <CheckCircle2 size={18}/> : <Truck size={18}/>}<span>{i.status === 'received' ? 'الاستلام مؤكّد بعد العدّ' : i.status === 'transit' ? online ? 'عند وصول القطعة، عدّها ثم أكّد الاستلام' : 'بانتظار تأكيد استلام الأونلاين' : `الحالة الآن: ${labels[i.status]}`}</span></p>{actions(i)}</footer></article>)}</section>
        </div>
        {online && <section className="op-shipping"><h2>التجميع والشحن</h2><button disabled={!ready || packed || cancelled || shipped} onClick={() => { setPacked(true); log('تم تغليف القطعتين بطرد واحد'); }}>تغليف القطعتين بطرد واحد</button><button disabled={!packed || shipped || cancelled} onClick={() => { setShipped(true); log('تسليم فعلي للشحن، انتهى حق الإلغاء'); }}>تأكيد التسليم الفعلي للشحن</button><p>{shipped ? 'انتهى حق الإلغاء بالتسليم الفعلي.' : 'يبقى الإلغاء متاحًا حتى التسليم الفعلي للشحن.'}</p>
          {!shipped && !cancelled && <details><summary>إلغاء الطلب وتحديد وجهات القطع</summary>{items.map(i => <label key={i.id}>{i.name}<select aria-label={`وجهة ${i.name}`} value={destinations[i.id] || ''} onChange={e => setDestinations(d => ({ ...d, [i.id]: e.target.value }))}><option value="">اختر الوجهة</option><option value={i.status === 'received' ? 'online' : 'source'}>{i.status === 'received' ? 'إعادتها لرصيد الأونلاين مرة واحدة' : i.status === 'transit' ? 'استلامها لدى الأونلاين، تبقى خارج المتاح حتى الاستلام' : i.status === 'shortage' ? 'تبقى خارج المتاح بالمصدر حتى التحقق' : 'تحريرها في مصدرها ضمن الرصيد / المنحة'}</option></select></label>)}<button disabled={items.some(i => !destinations[i.id])} onClick={() => { setCancelled(true); log('أُلغي الطلب مع حفظ وجهة كل قطعة'); }}>تأكيد إلغاء الطلب</button></details>}
          {cancelled && items.filter(i => i.status === 'transit').map(i => <div key={i.id}><p>{i.name}: خارج المتاح حتى الاستلام</p><button onClick={() => { update(i.id, 'received'); log('أعيدت القطعة المستلمة لرصيد الأونلاين مرة واحدة'); }}>استلام القطعة الملغاة وإعادتها للرصيد</button></div>)}
        </section>}
        <section className="op-messages"><h2>{online ? 'التواصل والتنسيق' : 'رسالة إلى الأونلاين'}</h2><p>محاكاة رسائل فقط، التواصل الحي وإسناد الموظفين مؤجّلان.</p><form onSubmit={e => { e.preventDefault(); if (draft.trim()) { log(draft.trim()); setDraft(''); } }}><input aria-label="نص الرسالة" placeholder={online ? 'اكتب رسالة تجهيز أو ملاحظة تواصل مع الزبونة' : 'اكتب تحديثًا عن حصّتك'} value={draft} onChange={e => setDraft(e.target.value)}/><button disabled={!draft.trim()}>إرسال تجريبي</button></form><ul>{messages.filter(m => online || m.startsWith(roles[role])).map((m, n) => <li key={n}>{m}</li>)}</ul></section>
        <details className="op-state"><summary>الحالة التجريبية المعروضة لهذا الدور</summary><pre dir="ltr">{JSON.stringify({ role, items: visible, ...(online ? { packed, shipped, cancelled, destinations } : {}) }, null, 2)}</pre></details>
      </main>
    </div>
  </div>;
}
