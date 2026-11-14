// Temporary inventory sections hosted inside the original product-management layout.
import { useState } from 'react';
import { Package, AlertTriangle, XCircle, Send } from 'lucide-react';
import StatCard from '../components/ui/StatCard.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import Button from '../components/ui/Button.jsx';
import Badge from '../components/ui/Badge.jsx';
import { toArabicNum } from '../utils/formatters.js';
import pages from './pages.module.css';
import styles from './ProductsManagementIntegrationPrototype.module.css';
import inventory from './BranchInventoryPrototype.module.css';
import { prototypePhoto } from './productRequestPrototypePhotos.js';

export default function BranchInventoryPrototype({ cards, location, openProduct, active, refillDraft, setRefillDraft }) {
  const [filter,setFilter]=useState('all');
  const target=cards.find(card=>card.id===refillDraft.productId);
  const {quantity,notice}=refillDraft;
  const setTarget=card=>setRefillDraft(current=>({...current,productId:card?.id || null}));
  const setQuantity=value=>setRefillDraft(current=>({...current,quantity:value}));
  const setNotice=value=>setRefillDraft(current=>({...current,notice:value}));
  const [requests,setRequests]=useState([{id:'REP-031',name:'صندوق موزاييك يدوي',quantity:3}]);
  if (!active) return null;
  const rows=cards.filter(card=>card.locations?.includes(location)).map(card=>({...card,stock:card.stockByLocation[location]||0}));
  const low=rows.filter(card=>card.stock>0&&card.stock<=3);
  const empty=rows.filter(card=>card.stock===0);
  const visible=filter==='low'?low:filter==='empty'?empty:rows;
  const stockBadge=card=><Badge text={card.stock===0?'نافد':card.stock<=3?'منخفض':'متوفر'} variant={card.stock===0?'danger':card.stock<=3?'warning':'success'}/>;
  function submitRequest(event) {
    event.preventDefault();
    const amount=Number(quantity);
    if (!target || !Number.isSafeInteger(amount) || amount<1) return;
    const id=`REP-${String(31+requests.length).padStart(3,'0')}`;
    setRequests(current=>[...current,{id,name:target.name,quantity:amount}]);
    setNotice(`تم إرسال الطلب ${id} إلى مدير المتاجر، بكمية ${toArabicNum(amount)} من ${target.name}. الرصيد لم يتغيّر.`);
    setTarget(null);
  }
  return <section className={inventory.workspace} aria-label="مخزون الفرع">
    <div className={inventory.metrics}>
      {[['all','أصناف الفرع',rows.length,Package,'blue'],['low','مخزون منخفض',low.length,AlertTriangle,'orange'],['empty','نافد المخزون',empty.length,XCircle,'red']].map(([key,label,value,icon,color])=><button key={key} className={styles.stockMetric} aria-label={`${label} ${toArabicNum(value)}`} aria-pressed={filter===key} onClick={()=>setFilter(key)}><StatCard icon={icon} label={label} value={toArabicNum(value)} color={color}/></button>)}
    </div>
    <section className={inventory.panel} aria-label="أرصدة الأصناف">
    <div className={inventory.heading}><div><h2>أرصدة {location}</h2><p>تنبيه عند ٣ قطع أو أقل.</p></div><span className={inventory.filterLabel}>{filter==='low'?'المخزون المنخفض':filter==='empty'?'الأصناف النافدة':'كل الأصناف'} · {toArabicNum(visible.length)}</span></div>
    <div className={`${inventory.table} ${inventory.stockTable}`}><DataTable rows={visible} emptyState={<div className={inventory.empty}><Package size={28} aria-hidden="true"/><strong>لا توجد أصناف {filter==='empty'?'نافدة':'مطابقة لهذا الفلتر'}</strong><Button size="sm" variant="outline" onClick={()=>setFilter('all')}>عرض كل الأصناف</Button></div>} headers={[
      {key:'name',label:'الصنف',render:(_,card)=><div className={inventory.productCell}><img src={prototypePhoto(card)} alt=""/><div><button className={`${styles.productName} ${inventory.product}`} onClick={()=>openProduct(card)}><strong>{card.name}</strong><small dir="ltr">{card.id}</small></button><span className={inventory.mobileStatus}>{stockBadge(card)}</span></div></div>},
      {key:'stock',label:'الرصيد الفعلي',render:value=><strong className={inventory.balance}>{toArabicNum(value)}</strong>},
      {key:'status',label:'الحالة',render:(_,card)=>stockBadge(card)},
      {key:'action',label:'إجراء',render:(_,card)=><Button size="sm" variant="outline" onClick={()=>{setTarget(card);setQuantity('2');setNotice('');}}>طلب تعبئة</Button>},
    ]}/></div>
    {target&&<form className={inventory.form} onSubmit={submitRequest}><div className={inventory.formTitle}><h3>طلب تعبئة: {target.name}</h3><p>يرسل الطلب إلى مدير المتاجر للمراجعة.</p></div><label>الكمية المطلوبة<input autoFocus aria-label="كمية التعبئة" type="number" min="1" step="1" required value={quantity} onChange={event=>setQuantity(event.target.value)}/></label><div className={inventory.formActions}><Button type="submit" icon={Send}>إرسال إلى مدير المتاجر</Button><Button type="button" variant="ghost" onClick={()=>setTarget(null)}>إلغاء</Button></div></form>}
    </section>
    {notice&&<p className={inventory.notice} role="status">{notice}</p>}
    <section className={inventory.panel} aria-label="طلبات تعبئة الفرع"><div className={inventory.heading}><div><h2>طلبات التعبئة</h2><p>الطلبات المعلّقة لا تغيّر الرصيد، وتبقى مستقلة عن طلبات تعديل الكتالوج.</p></div><span>{requests.length===1?'طلب واحد':`${toArabicNum(requests.length)} طلبات`}</span></div><div className={`${inventory.table} ${inventory.requestsTable}`}><DataTable rows={requests} headers={[{key:'id',label:'الطلب'},{key:'name',label:'الصنف',render:(_,request)=><div className={inventory.requestProduct}><strong>{request.name}</strong><span className={inventory.mobileRequest}><small dir="ltr">{request.id}</small><Badge text="بانتظار مدير المتاجر" variant="warning"/></span></div>},{key:'quantity',label:'الكمية المطلوبة',render:value=><strong className={inventory.balance}>{toArabicNum(value)}</strong>},{key:'status',label:'الحالة',render:()=> <Badge text="بانتظار مدير المتاجر" variant="warning"/>}]}/></div></section>
  </section>;
}

export function BranchDayPrototype({ active }) {
  const [day,setDay]=useState('2026-11-13');
  if (!active) return null;
  const rows=day==='2026-11-13'?[{id:'SALE-91',name:'صندوق موزاييك يدوي',type:'بيع حضوري',incoming:0,outgoing:1},{id:'TR-189',name:'صندوق موزاييك يدوي',type:'استلام جزئي: وصل ١ من ٢، الباقي قيد التحقق',incoming:1,outgoing:0},{id:'ISSUE-12',name:'صينية نحاس مطروقة',type:'صرف داخلي',incoming:0,outgoing:1}]:[];
  return <section className={pages.sectionCard} aria-label="حركة الفرع اليومية"><h2 className={pages.cardTitle}>حركة اليوم</h2><label className={styles.dayPicker}>يوم الحركة<input aria-label="يوم الحركة" type="date" value={day} onChange={event=>setDay(event.target.value)}/></label><p className={styles.inventoryHint}>العمليات التي غيّرت الرصيد فعلياً فقط. بيانات حركة توضيحية للمعاينة.</p><p className={styles.inventoryHint}>مبيعات: {toArabicNum(rows.filter(row=>row.type==='بيع حضوري').reduce((sum,row)=>sum+row.outgoing,0))}، وارد: {toArabicNum(rows.reduce((sum,row)=>sum+row.incoming,0))}، صادر: {toArabicNum(rows.reduce((sum,row)=>sum+row.outgoing,0))}</p><DataTable rows={rows} headers={[{key:'id',label:'المرجع'},{key:'name',label:'الصنف'},{key:'type',label:'الحركة'},{key:'incoming',label:'الوارد الفعلي',render:toArabicNum},{key:'outgoing',label:'الصادر الفعلي',render:toArabicNum}]}/></section>;
}
