// Photo-card intake prototype, extending the review chat's accepted design D.
import { useState } from 'react';
import { ArrowLeft, Check, Clock3, MapPin, Menu, Plus, Search } from 'lucide-react';
import Sidebar from '../components/Sidebar.jsx';
import Modal from '../components/ui/Modal.jsx';
import ProductRequestReviewPrototype from './ProductRequestReviewPrototype.jsx';
import StockTransfersPrototype from './StockTransfersPrototype.jsx';
import { prototypePhoto, quantityLabel } from './productRequestPrototypePhotos.js';
import { formatCurrency } from '../utils/formatters.js';
import shell from '../App.module.css';
import styles from './ProductIntakeCardsPrototype.module.css';

const roles = { branch: 'مدير الفرع', stores: 'مدير المتاجر', online: 'مدير الأونلاين' };
const freshDraft = () => ({ kind: 'existing', productId: 'DA-331', quantity: '1', location: 'المستودع', name: '', details: '', price: '' });

export default function ProductIntakeCardsPrototype() {
  const [role, setRole] = useState('branch');
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') === 'transfers' ? 'transfers' : 'intake');
  const [draft, setDraft] = useState(freshDraft);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const change = (field, value) => setDraft(current => ({ ...current, [field]: value }));
  const location = role === 'branch' ? 'الميدان' : role === 'online' ? 'الأونلاين' : draft.location;
  function changeRole(nextRole) {
    setRole(nextRole);
    setOpen(false);
    setMessage('');
    setQuery('');
    if (tab !== 'transfers' && (nextRole === 'branch' || tab === 'stock' || tab === 'requests')) setTab('intake');
  }
  function changeTab(nextTab) {
    setTab(nextTab);
    const url = new URL(window.location.href);
    if (nextTab === 'transfers') url.searchParams.set('tab', nextTab);
    else url.searchParams.delete('tab');
    window.history.replaceState({}, '', url);
  }
  function selectCard(card) { setDraft({ ...freshDraft(), productId: card.id }); setOpen(true); setMessage(''); }
  return <div className={`${shell.layout} ${styles.workspace}`} dir="rtl">
    <Sidebar activePage="products" onNavigate={() => setTab('intake')} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} mobileOpen={mobile} onMobileClose={() => setMobile(false)} />
    <div className={shell.body}>
      <header className={styles.topbar}><button type="button" className={styles.menu} aria-label="فتح القائمة" onClick={() => setMobile(true)}><Menu size={20} /></button><span>إدارة المنتجات / {tab === 'transfers' ? 'التحويلات' : 'إضافة البضاعة'}</span><strong>{roles[role]}</strong></header>
      <main id="main-content" className={styles.page}>
        <header className={styles.heading}><div><h1>{tab === 'transfers' ? 'تحويل البضاعة بين المواقع' : 'إضافة البضاعة'}</h1><p>{tab === 'transfers' ? 'تابع التحويل من تأكيد الإرسال حتى عدّ الاستلام.' : 'اختَر بطاقة الصنف، وحدّد الكمية وموقعها.'}</p></div><span className={styles.demo}>نموذج تجريبي، البيانات داخل الذاكرة</span></header>
        <div className={styles.rolebar}><span>معاينة بصلاحية</span><div role="group" aria-label="الدور الحالي">{Object.entries(roles).map(([key, label]) => <button key={key} type="button" aria-pressed={role === key} onClick={() => changeRole(key)}>{label}</button>)}</div><span><MapPin size={15} />{role === 'stores' ? 'كل المتاجر والمستودعات' : role === 'online' ? 'متجر الأونلاين' : 'فرع الميدان'}</span></div>
        <nav className={styles.tabs} aria-label="أقسام البضاعة">{[['intake','إضافة البضاعة'], ...(role === 'stores' ? [['stock','بطاقات الأصناف والأرصدة']] : []), ['transfers','التحويلات'], ...(role === 'branch' ? [['requests','طلباتي']] : [['review','مراجعة الطلبات']])].map(([key,label]) => <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => changeTab(key)}>{label}</button>)}</nav>
        {message && <p className={styles.feedback} role="status"><Check size={18} />{message}</p>}
        <ProductRequestReviewPrototype reviewerRole={role === 'online' ? 'مدير الأونلاين' : 'مدير المتاجر'} onReviewerChange={name=>changeRole(name==='مدير الأونلاين' ? 'online' : 'stores')} renderWorkspace={({review, catalogCards, requests, submitIntake, updateLocationStock}) => {
          const selected = catalogCards.find(card => card.id === draft.productId);
          const filtered = catalogCards.filter(card => (role === 'stores' || card.stockByLocation[location] > 0) && `${card.name} ${card.id} ${card.details}`.includes(query.trim()));
          function submit(event) {
            event.preventDefault();
            const id = submitIntake(draft, role);
            setMessage(role === 'branch' ? `تم إرسال الطلب ${id} للمراجعة. ستُضاف الكمية بعد الاعتماد.` : `تمت إضافة ${quantityLabel(draft.quantity)} إلى ${location}.`);
            setOpen(false);
          }
          return <>
            <div hidden={tab !== 'review' || role === 'branch'}>{review}</div>
            {(tab === 'intake' || (tab === 'stock' && role === 'stores')) && <>
              <div className={styles.toolbar}><div><h2>{tab === 'stock' ? 'بطاقات الأصناف والأرصدة' : 'اختَر الصنف الموجود'}</h2><p>{tab === 'stock' ? 'بطاقة واحدة مشتركة، وكمية مستقلة في كل موقع.' : 'افتح بطاقة الصنف لإضافة دفعة. إذا كان الصنف غير موجود، أضفه كصنف جديد.'}</p></div><button className={styles.primary} type="button" onClick={() => {setDraft({...freshDraft(), kind:'new'});setOpen(true);setMessage('');}}><Plus size={18}/>صنف جديد</button></div>
              <label className={styles.search}><Search size={18}/><input aria-label="البحث عن صنف" placeholder="ابحث بالاسم أو رقم البطاقة أو المواصفات" value={query} onChange={event=>setQuery(event.target.value)}/></label>
              <div className={styles.grid}>{filtered.map(card => <button key={card.id} type="button" className={styles.card} aria-label={`إضافة دفعة ${card.id}`} onClick={()=>selectCard(card)}><div className={styles.media}><img src={prototypePhoto(card)} alt={card.name}/><span>{card.id}</span></div><div className={styles.cardBody}><h3>{card.name}</h3><p>{card.details}</p>{tab === 'stock' ? <dl>{Object.entries(card.stockByLocation).filter(([name])=>role === 'stores' || name === (role === 'online' ? 'الأونلاين' : 'الميدان')).map(([name,qty])=><div key={name}><dt>{name}</dt><dd>{quantityLabel(qty)}</dd></div>)}</dl> : <p className={styles.location}><MapPin size={15}/>{role === 'stores' ? 'إجمالي كل المواقع' : location}<strong>{quantityLabel(role === 'stores' ? Object.values(card.stockByLocation).reduce((sum,n)=>sum+n,0) : card.stockByLocation[location])}</strong></p>}<div className={styles.cardBottom}><strong>{formatCurrency(card.price)}</strong><span>إضافة دفعة <ArrowLeft size={16}/></span></div></div></button>)}</div>
              {!filtered.length && <p className={styles.empty}>ما في صنف مطابق. جرّب اسمًا آخر أو أضف صنفًا جديدًا.</p>}
            </>}
            {tab === 'requests' && <section><h2>طلبات فرع الميدان</h2><div className={styles.requestList}>{requests.filter(item=>item.store==='الميدان').map(item=><article key={item.id}><img src={prototypePhoto(item)} alt={item.productName}/><div><strong>{item.productName}</strong><p>{item.id} · {quantityLabel(item.quantity)}</p><p>{item.rejectionReason || item.resolution || 'بانتظار مراجعة مدير المتاجر أو مدير الأونلاين'}</p></div><span>{({pending:'بانتظار المراجعة',approved:'تم الاعتماد',linked:'تم الربط ببطاقة موجودة',rejected:'مرفوض'})[item.status]}</span></article>)}</div></section>}
            <div hidden={tab !== 'transfers'}><StockTransfersPrototype role={role} catalogCards={catalogCards} updateLocationStock={updateLocationStock}/></div>
            <Modal isOpen={open} onClose={()=>setOpen(false)} title={draft.kind==='new' ? 'إضافة صنف جديد' : 'إضافة دفعة لصنف موجود'} size="lg" footer={<div className={styles.formFooter}><span>{role==='branch' ? 'طلب للمراجعة، الرصيد يتغيّر بعد الاعتماد' : 'إضافة مباشرة إلى الموقع المحدّد'}</span><button type="submit" form="intake-card-form" className={styles.primary}>{role==='branch' ? 'إرسال طلب الإضافة' : 'إضافة واعتماد مباشرة'}<ArrowLeft size={17}/></button></div>}>
              <form id="intake-card-form" className={styles.form} onSubmit={submit}>
                {draft.kind==='existing' && selected && <div className={styles.summary}><img src={prototypePhoto(selected)} alt={selected.name}/><div><h3>{selected.name}</h3><p>{selected.id} · {formatCurrency(selected.price)}</p><p>{selected.details}</p></div></div>}
                {draft.kind==='new' && <><label>اسم الصنف<input required value={draft.name} onChange={event=>change('name',event.target.value)}/></label><label>المادة والمواصفات<textarea required rows="3" value={draft.details} onChange={event=>change('details',event.target.value)}/></label><label>السعر المقترح<input required type="number" min="1" value={draft.price} onChange={event=>change('price',event.target.value)}/></label></>}
                <div className={styles.fields}><label>الكمية الواردة<input type="number" min="1" step="1" required value={draft.quantity} onChange={event=>change('quantity',event.target.value)}/></label><label>موقع الكمية{role==='stores' ? <select value={draft.location} onChange={event=>change('location',event.target.value)}><option>الميدان</option><option>باب توما</option><option>المستودع</option></select> : <input readOnly value={location}/>}</label></div>
                {role==='branch' && <p className={styles.note}><Clock3 size={17}/>مدير المتاجر أو مدير الأونلاين بيراجع الطلب قبل إضافة الكمية.</p>}
              </form>
            </Modal>
          </>;
        }}/>
      </main>
    </div>
  </div>;
}
