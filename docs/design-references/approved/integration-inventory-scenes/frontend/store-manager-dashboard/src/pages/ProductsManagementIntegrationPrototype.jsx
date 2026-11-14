// Selected A entry-point for the product-management integration prototype.
// Approved intake, review D, transfer B and POS A stay intact; all mutations are in memory.
import { useEffect, useState } from 'react';
import { ArrowRight, ClipboardList, Eye, Grid2X2, List, Menu, Package, Pencil, Plus, Power, RotateCcw, Send, Truck } from 'lucide-react';
import Sidebar from '../components/Sidebar.jsx';
import { menuItems } from '../data/menuData.js';
import Button from '../components/ui/Button.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import FilterBar from '../components/ui/FilterBar.jsx';
import PrototypePhotoUpload from './PrototypePhotoUpload.jsx';
import intakeStyles from './ProductIntakeCardsPrototype.module.css';
import Badge from '../components/ui/Badge.jsx';
import ActionMenu from '../components/ui/ActionMenu.jsx';
import Modal from '../components/ui/Modal.jsx';
import ProductRequestReviewPrototype from './ProductRequestReviewPrototype.jsx';
import ProductIntakeDialogPrototype from './ProductIntakeDialogPrototype.jsx';
import MarketingSceneDraftPrototype from './MarketingSceneDraftPrototype.jsx';
import StockTransfersPrototype from './StockTransfersPrototype.jsx';
import PosPrototypePage from './PosPrototypePage.jsx';
import BranchInventoryPrototype, { BranchDayPrototype } from './BranchInventoryPrototype.jsx';
import { prototypePhoto, quantityLabel } from './productRequestPrototypePhotos.js';
import { formatCurrency, toArabicNum } from '../utils/formatters.js';
import shell from '../App.module.css';
import original from './ProductsPage.module.css';
import styles from './ProductsManagementIntegrationPrototype.module.css';
import vaseSource from '../assets/marketing-vase-source-prototype.png';
import vaseScene from '../assets/marketing-vase-scene-prototype.png';
import mosaicScene from '../assets/marketing-mosaic-scene-prototype.png';

const roles = { branch:'مدير الفرع', stores:'مدير المتاجر', online:'مدير الأونلاين' };
const sites = ['الميدان','باب توما','الأونلاين','المستودع'];
const freshDraft = (productId='DA-518') => ({kind:'existing',productId,quantity:'1',location:'المستودع',name:'',details:'',price:'',image:'',sceneImage:'',includeMarketingScene:false});
const initialTransfers = [{id:'TR-0204', productId:'DA-518', productName:'صندوق موزاييك يدوي', creator:'مدير المتاجر', sender:'الميدان', receiver:'باب توما', sentQuantity:2, receivedQuantity:0, status:'awaiting_sender'}];

function VisibilitySwitch({ label, name, checked, disabled = false, disabledText = 'المتجر مخفي بالكامل', iconOnly = false, onChange }) {
  return <button type="button" role="switch" aria-label={name} aria-checked={checked} title={disabled ? disabledText : checked?'ظاهر أونلاين':'مخفي أونلاين'} disabled={disabled} className={`${styles.visibilitySwitch} ${iconOnly?styles.iconOnly:''}`} onClick={onChange}>
    {!iconOnly && <span><strong>{label}</strong></span>}
    <Power size={20} className={styles.powerIndicator} aria-hidden="true"/>
  </button>;
}

export default function ProductsManagementIntegrationPrototype() {
  const [role,setRole] = useState('branch');
  useEffect(()=>{document.body.classList.add('product-management-prototype');return ()=>document.body.classList.remove('product-management-prototype');},[]);
  return <ProductRequestReviewPrototype reviewerRole={role==='online' ? roles.online : roles.stores} renderWorkspace={model => <Workspace model={model} role={role} setRole={setRole}/>}/>;
}

function Workspace({ model, role, setRole }) {
  const {catalogCards,requests,review,submitIntake,submitModification,updateLocationStock}=model;
  const scenario=new URLSearchParams(window.location.search).get('scenario');
  const isNewSceneScenario=scenario==='marketing-add';
  const isEditSceneScenario=scenario==='marketing-edit';
  const sceneEditCard=catalogCards.find(item=>item.id==='DA-518');
  const [section,setSection]=useState('products');
  const [view,setView]=useState('table');
  const [search,setSearch]=useState('');
  const [category,setCategory]=useState('');
  const [status,setStatus]=useState('');
  const [price,setPrice]=useState('');
  const [locationFilter,setLocationFilter]=useState('');
  const [selectedId,setSelectedId]=useState('DA-518');
  const [draft,setDraft]=useState(()=>isNewSceneScenario ? {...freshDraft(null),kind:'new',name:'مزهرية زجاج منفوخ',details:'زجاج أزرق منفوخ يدوياً، بطوق بلون العسل',price:'120',quantity:'1',location:'الميدان',family:'glass-vase',image:vaseSource} : freshDraft());
  const [intakeOpen,setIntakeOpen]=useState(isNewSceneScenario);
  const [editOpen,setEditOpen]=useState(isEditSceneScenario);
  const [detailOpen,setDetailOpen]=useState(false);
  const [detailImageSelection,setDetailImageSelection]=useState({productId:'DA-518',index:0});
  const [proposal,setProposal]=useState(()=>isEditSceneScenario&&sceneEditCard ? {name:sceneEditCard.name,details:sceneEditCard.details,price:String(sceneEditCard.price),image:prototypePhoto(sceneEditCard),sceneImage:'',includeMarketingScene:false} : {});
  const [notice,setNotice]=useState('');
  const [collapsed,setCollapsed]=useState(false);
  const [mobile,setMobile]=useState(false);
  const [published,setPublished]=useState({});
  const [productPublished,setProductPublished]=useState({});
  const [storePublished,setStorePublished]=useState({});
  const [transfers,setTransfers]=useState(initialTransfers);
  const [transferDraft,setTransferDraft]=useState({productId:'DA-518',sender:'الميدان',receiver:'باب توما',quantity:'2'});
  const [transferOpen,setTransferOpen]=useState(false);
  const [refillDraft,setRefillDraft]=useState({productId:null,quantity:'2',notice:''});
  const ownLocation=role==='online' ? 'الأونلاين' : 'الميدان';
  const canPublish=role!=='branch';
  const currentLocation=canPublish ? locationFilter : ownLocation;
  const selected=catalogCards.find(card=>card.id===selectedId) || catalogCards[0];
  const detailImages=selected ? [{label:'صورة الصنف',src:prototypePhoto(selected)},...(selected.marketingScene ? [{label:'المشهد المعتمد',src:selected.marketingScene}] : [])] : [];
  const activeDetailImageIndex=detailImageSelection.productId===selectedId ? detailImageSelection.index : 0;
  const categoryOf=card=>card.family==='mosaic-box' ? 'خشب مطعّم' : card.family==='glass-vase' ? 'زجاج منفوخ' : 'نحاسيات';
  const physical=(card,site=currentLocation)=>site ? card.stockByLocation[site] || 0 : Object.values(card.stockByLocation).reduce((a,b)=>a+b,0);
  const reserved=(card,site)=>transfers.filter(item=>item.productId===card.id && item.sender===site && ['in_transit','shortage'].includes(item.status)).reduce((total,item)=>total+item.sentQuantity-item.receivedQuantity,0);
  const available=(card,site)=>Math.max(0,physical(card,site)-reserved(card,site));
  const filtered=catalogCards.filter(card=>{
    const stock=physical(card);
    // Explicit site membership preserves zero-stock items without exposing another site's stock.
    const member=canPublish ? (!locationFilter || card.locations?.includes(locationFilter) || stock>0) : card.locations?.includes(ownLocation) || stock>0;
    return member && `${card.name} ${card.id} ${card.details}`.includes(search.trim()) && (!category || categoryOf(card)===category) && (!status || (status==='active' ? stock>0 : stock===0)) && (!price || (price==='low' ? card.price<200 : card.price>=200));
  });
  function openIntake(card,kind='existing') {setSelectedId(card?.id || selectedId);setDraft({...freshDraft(card?.id),kind});setIntakeOpen(true);setNotice('');}
  function openEdit(card) {setSelectedId(card.id);setProposal({name:card.name,details:card.details,price:String(card.price),image:card.image || prototypePhoto(card),sceneImage:'',includeMarketingScene:false});setEditOpen(true);}
  function openDetails(card) {setSelectedId(card.id);setDetailImageSelection({productId:card.id,index:0});setDetailOpen(true);}
  function openTransfer(card) {setSelectedId(card.id);setSection('transfers');setTransferDraft(current=>({...current,productId:card.id}));setTransferOpen(true);}
  function openRefill(card) {setSelectedId(card.id);setRefillDraft({productId:card.id,quantity:'2',notice:''});setSection('inventory');}
  function actions(card) {return [
    {label:'عرض الصنف',icon:Eye,onClick:()=>openDetails(card)},
    {label:'إضافة دفعة',icon:Plus,onClick:()=>openIntake(card)},
    ...(role==='branch' ? [{label:'طلب تعبئة',icon:Package,onClick:()=>openRefill(card)}] : []),
    {label:'طلب تعديل',icon:Pencil,onClick:()=>openEdit(card)},
    {label:'نقل بضاعة',icon:Truck,onClick:()=>openTransfer(card)},
  ];}
  function returnToProducts() {setSection('products');setNotice('رجعت لنفس البحث والفلاتر.');}
  function changeRole(value) {setRole(value);setSection('products');setIntakeOpen(false);setEditOpen(false);setDetailOpen(false);setNotice('');setLocationFilter('');}

  function submit(event) {event.preventDefault();const id=submitIntake(draft,role);setNotice(role==='branch' ? `انرسل الطلب ${id} للمراجعة، الرصيد ما تغيّر بعد.` : `انضافت ${quantityLabel(draft.quantity)} للموقع المحدد.`);setIntakeOpen(false);}
  function submitEdit(event) {event.preventDefault();const id=submitModification(selected.id,proposal,role);setEditOpen(false);setNotice(`انرسل طلب التعديل ${id}. السعر والصور المشتركة بيتغيّروا بعد الاعتماد.`);}
  function publicationControls(card) {
    return <div className={styles.visibilityList}>{sites.map(site=>{
      const storeVisible=storePublished[site]!==false;
      const key=`${card.id}:${site}`;
      const productVisible=productPublished[card.id]!==false;
      return <VisibilitySwitch key={site} label={site} name={`ظهور ${card.name} من ${site} أونلاين`} checked={productVisible && storeVisible && published[key]!==false} disabled={!productVisible || !storeVisible} disabledText={!productVisible?'الصنف مخفي بالكامل':'المتجر مخفي بالكامل'} onChange={()=>setPublished(current=>({...current,[key]:current[key]===false}))}/>;
    })}</div>;
  }
  function productVisibilityControl(card, iconOnly = false) {
    const visible=productPublished[card.id]!==false;
    return <VisibilitySwitch iconOnly={iconOnly} label={visible?'إخفاء المنتج':'إظهار المنتج'} name={`ظهور ${card.name} أونلاين`} checked={visible} onChange={()=>setProductPublished(current=>({...current,[card.id]:current[card.id]===false}))}/>;
  }
  const nav=[...menuItems.slice(0,2),{id:'pos',icon:'orders',label:'بيع حضوري'},...menuItems.slice(2)].filter(item=>(role!=='branch'||item.id!=='inventory')&&!(role==='branch'&&item.id==='marketing-scene'));
  const sectionLinks=[['products','المنتجات'],['requests',role==='branch' ? 'طلباتي' : 'مراجعة الطلبات'],['transfers','التحويلات'],['inventory','إدارة المخزون'],['day','حركة اليوم']];
  const headers=[
    {key:'image',label:'الصورة',render:(_,card)=><img className={styles.thumb} src={prototypePhoto(card)} alt={card.name}/>},
    {key:'name',label:'اسم المنتج',render:(_,card)=><button className={styles.productName} onClick={()=>{setSelectedId(card.id);setDetailOpen(true);}}><strong>{card.name}</strong><small dir="ltr">{card.id}</small></button>},
    ...(canPublish ? [{key:'store',label:'المتجر',render:(_,card)=>currentLocation || <div className={styles.siteList}>{sites.filter(site=>card.locations?.includes(site)||card.stockByLocation[site]>0).map(site=><span key={site}><span>{site}</span><b>{toArabicNum(card.stockByLocation[site]||0)}</b></span>)}</div>}] : []),
    {key:'category',label:'التصنيف',render:(_,card)=><Badge text={categoryOf(card)} variant="gold"/>},
    {key:'price',label:'السعر',render:value=>formatCurrency(value)},
    {key:'stock',label:'المخزون',render:(_,card)=>quantityLabel(physical(card))},
    {key:'status',label:'الحالة',render:(_,card)=><Badge text={physical(card)>0 ? 'نشط' : 'نفد المخزون'} variant={physical(card)>0 ? 'success' : 'danger'}/>},
    ...(canPublish ? [{key:'publication',label:'الظهور أونلاين',render:(_,card)=>productVisibilityControl(card,true)}] : []),
    {key:'actions',label:'إجراءات',render:(_,card)=><ActionMenu actions={actions(card)}/>},
  ];
  const resetFilters=()=>{setSearch('');setCategory('');setStatus('');setPrice('');setLocationFilter('');};
  return <div className={shell.layout} dir="rtl">
    <Sidebar activePage={section==='pos' ? 'pos' : 'products'} prototypeItems={nav} onNavigate={key=>{setMobile(false);if(key==='pos') {if(role==='branch')setSection('pos');else setNotice('البيع الحضوري من رصيد الفرع، جرّب دور مدير الفرع.');} else if(key==='products'||key==='inventory')setSection(key);else setNotice('هالقسم خارج نطاق تجربة إدارة المنتجات.');}} collapsed={collapsed} onToggle={()=>setCollapsed(!collapsed)} mobileOpen={mobile} onMobileClose={()=>setMobile(false)}/>
    <div className={shell.body}>
      <header className={styles.topbar}><button className={styles.mobileMenu} aria-label="فتح القائمة" onClick={()=>setMobile(true)}><Menu size={22}/></button><strong>إدارة المنتجات</strong><span>الفن الدمشقي</span></header>
      <main id="main-content" className={`${shell.content} ${styles.content}`}>
        <div className={styles.demo}><span>معاينة تجريبية، كل التغييرات بهالجلسة بس</span><label>جرّب بصلاحية<select aria-label="الدور الحالي" value={role} onChange={event=>changeRole(event.target.value)}>{Object.entries(roles).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
        <header className={original.pageHeader}><div className={original.headerTitleBlock}><div className={original.headerIcon}><Package size={32}/></div><div><h1 className={original.pageTitle}>{section==='pos' ? 'البيع الحضوري' : 'إدارة المنتجات'}</h1><p className={original.pageSubtitle}>{canPublish ? 'عرض وتتبع منتجات كل المتاجر والمستودع' : `عرض وتتبع منتجات ${ownLocation}`}</p></div></div>{section!=='pos' && <div className={original.headerActions}>{section==='products' ? <><div className={original.viewToggle}><Button size="sm" variant={view==='table' ? 'primary':'ghost'} icon={List} aria-label="عرض الجدول" onClick={()=>setView('table')}/><Button size="sm" variant={view==='grid' ? 'primary':'ghost'} icon={Grid2X2} aria-label="عرض الشبكة" onClick={()=>setView('grid')}/></div><Button icon={Plus} onClick={()=>openIntake(null,'new')}>إضافة منتج</Button></> : <Button variant="outline" icon={ArrowRight} onClick={returnToProducts}>رجوع للمنتجات</Button>}</div>}</header>
        {section!=='pos' && <nav className={styles.workbench} aria-label="أقسام إدارة المنتجات">{sectionLinks.map(([key,label])=>{const Icon=({products:Package,requests:ClipboardList,transfers:Truck,inventory:Package,day:ClipboardList})[key];return <button key={key} type="button" aria-current={section===key?'page':undefined} onClick={()=>setSection(key)}><Icon size={18} aria-hidden="true"/>{label}</button>;})}</nav>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        <div hidden={section!=='products'}>
          <FilterBar resetIcon={RotateCcw} className={`${styles.filters} ${!canPublish?styles.ownSiteFilters:''}`} filters={[
            {type:'search',label:'البحث',placeholder:'بحث عن منتج...',value:search,onChange:setSearch},
            ...(canPublish ? [{type:'select',label:'المتجر',value:locationFilter,onChange:setLocationFilter,options:['الميدان','باب توما','الأونلاين','المستودع'].map(name=>({value:name,label:name}))}] : []),
            {type:'select',label:'التصنيف',value:category,onChange:setCategory,options:['خشب مطعّم','نحاسيات','زجاج منفوخ'].map(name=>({value:name,label:name}))},
            {type:'select',label:'الحالة',value:status,onChange:setStatus,options:[{value:'active',label:'نشط'},{value:'empty',label:'نفد المخزون'}]},
            {type:'select',label:'السعر',value:price,onChange:setPrice,options:[{value:'low',label:'أقل من ٢٠٠ $'},{value:'high',label:'٢٠٠ $ وأكثر'}]},
          ]} onReset={resetFilters} activeCount={[search,category,status,price,locationFilter].filter(Boolean).length}/>
          <div className={`${original.tableCard} ${styles.catalogTable}`}>{view==='table' ? <DataTable headers={headers} rows={filtered} pagination={{page:1,pageSize:10,total:filtered.length,onPageChange:()=>{},onPageSizeChange:()=>{}}}/> : <div className={original.productGrid}>{filtered.map(card=><article className={`${original.productCard} ${selectedId===card.id ? styles.selectedCard:''}`} key={card.id}><button className={styles.cardPhoto} aria-label={`فتح ${card.name}`} onClick={()=>{setSelectedId(card.id);setDetailOpen(true);}}><img src={prototypePhoto(card)} alt={card.name}/><Badge text={physical(card)>0?'نشط':'نفد المخزون'} variant={physical(card)>0?'success':'danger'}/></button><div className={original.cardContent}><h3 className={original.cardName}>{card.name}</h3><div className={original.cardMeta}><Badge text={categoryOf(card)} variant="gold"/><strong>{formatCurrency(card.price)}</strong></div><div className={original.cardFooter}><span>المخزون: {quantityLabel(physical(card))}</span><ActionMenu actions={actions(card)}/></div>{canPublish && <section className={styles.cardPublication} aria-label={`ظهور ${card.name} أونلاين`}><h4>الظهور أونلاين</h4>{productVisibilityControl(card)}</section>}</div></article>)}</div>}</div>
          {canPublish && <section className={styles.publication} aria-label="ظهور منتجات المتاجر أونلاين"><div className={styles.publicationHeading}><div><h2>ظهور منتجات المتاجر أونلاين</h2><p>إخفاء متجر هون بيخفي كل منتجاته أونلاين، وبيحافظ على إعدادات كل صنف.</p></div><Eye size={22} aria-hidden="true"/></div><div className={styles.storeSwitches}>{sites.map(site=><VisibilitySwitch key={site} label={site} name={`ظهور كل منتجات ${site} أونلاين`} checked={storePublished[site]!==false} onChange={()=>setStorePublished(current=>({...current,[site]:current[site]===false}))}/>)}</div></section>}
        </div>
        <div hidden={section!=='requests'}>{role==='branch' ? <section><h2>طلباتي</h2><div className={styles.requests}>{requests.filter(item=>item.store==='الميدان').map(item=><article key={item.id}><img className={styles.thumb} src={prototypePhoto(item)} alt={item.productName}/><div><strong>{item.productName}</strong><p>{item.id} · {item.rejectionReason || item.resolution || 'بانتظار المراجعة'}</p></div><Badge text={item.status==='pending'?'بانتظار المراجعة':item.status==='rejected'?'مرفوض':'محسوم'} variant={item.status==='pending'?'warning':'success'}/></article>)}</div></section> : review}</div>
        <div hidden={section!=='transfers'}><StockTransfersPrototype creationDraft={transferDraft} onCreationDraftChange={setTransferDraft} creationOpen={transferOpen} onCreationOpenChange={setTransferOpen} role={role} catalogCards={catalogCards} updateLocationStock={updateLocationStock} sharedTransfers={transfers} onTransfersChange={setTransfers}/></div>
        {role==='branch' && <div hidden={section!=='pos'}><PosPrototypePage products={catalogCards.filter(card=>card.locations?.includes('الميدان') || physical(card,'الميدان')>0).map(card=>({...card,category:categoryOf(card),stock:available(card,'الميدان'),image:prototypePhoto(card)}))} locationName="فرع الميدان" onSale={lines=>{for(const line of lines){const card=catalogCards.find(card=>card.id===line.productId);updateLocationStock(card.id,{...card.stockByLocation,الميدان:card.stockByLocation.الميدان-line.quantity});}}}/></div>}
        <BranchInventoryPrototype active={section==='inventory'} cards={catalogCards} location={ownLocation} refillDraft={refillDraft} setRefillDraft={setRefillDraft} openProduct={card=>{setSelectedId(card.id);setDetailOpen(true);}}/>
        <BranchDayPrototype active={section==='day'}/>
        <ProductIntakeDialogPrototype open={intakeOpen} setOpen={setIntakeOpen} draft={draft} setDraft={setDraft} selected={catalogCards.find(card=>card.id===draft.productId)} role={role} submit={submit}/>
        <Modal isOpen={detailOpen} onClose={()=>setDetailOpen(false)} title={selected?.name} size={canPublish?'xl':'lg'}>
          <div className={styles.detail}>
            <div className={styles.detailPhoto}>
              <img src={detailImages[activeDetailImageIndex]?.src || prototypePhoto(selected)} alt={detailImages[activeDetailImageIndex]?.label || selected?.name}/>
              {detailImages.length > 1 && <div className={styles.detailGallery} aria-label="معرض صور الصنف">
                {detailImages.map((image,index)=><button key={image.label} type="button" aria-pressed={activeDetailImageIndex===index} onClick={()=>setDetailImageSelection({productId:selected.id,index})}>{image.label}</button>)}
              </div>}
              <span dir="ltr">{selected?.id}</span>
            </div>
            <div className={styles.detailInfo}>
              <Badge text={categoryOf(selected)} variant="gold"/>
              <p className={styles.detailDescription}>{selected?.details}</p>
              <div className={styles.detailPrice}><span>السعر الأساسي</span><strong>{formatCurrency(selected?.price)}</strong></div>
              <section className={styles.detailStock}><h3>{canPublish?'الأرصدة حسب المتجر':'رصيد الفرع'}</h3><dl>{(canPublish?sites:[ownLocation]).map(site=><div key={site}><dt>{site}</dt><dd>{quantityLabel(selected.stockByLocation[site]||0)}</dd></div>)}</dl></section>
              {canPublish && <section className={styles.detailPublication}><h3>ظهور المنتج أونلاين حسب المتجر</h3>{publicationControls(selected)}</section>}
            </div>
          </div>
          <div className={styles.detailActions}>{actions(selected).slice(1).map(action=><Button key={action.label} variant="outline" icon={action.icon} onClick={()=>{setDetailOpen(false);action.onClick();}}>{action.label}</Button>)}{canPublish && <div className={styles.detailGlobalVisibility}>{productVisibilityControl(selected)}</div>}</div>
        </Modal>
        <Modal isOpen={editOpen} onClose={()=>setEditOpen(false)} title={`طلب تعديل: ${selected?.name}`} size="lg" footer={<div className={intakeStyles.formFooter}>
          <span>{proposal.sceneImage && proposal.includeMarketingScene ? 'سيظهر المشهد في معرض الصنف بعد اعتماد التعديل.' : 'تُراجع التعديلات قبل تحديث الصنف.'}</span>
          <Button type="submit" form="product-image-edit-form" icon={Send}>{proposal.sceneImage && proposal.includeMarketingScene ? 'إرسال طلب تعديل الصور' : 'إرسال طلب التعديل'}</Button>
        </div>}>
          <form id="product-image-edit-form" className={`${styles.editForm} ${intakeStyles.form}`} onSubmit={submitEdit}>
            <PrototypePhotoUpload image={proposal.image} label="صورة مقترحة" emptyTitle="ارفع صورة جديدة للصنف" onChange={image=>setProposal(current=>({...current,image,sceneImage:'',includeMarketingScene:false}))}/>
            <MarketingSceneDraftPrototype sourceImage={proposal.image} sceneImage={proposal.sceneImage} sampleScene={selected?.family==='mosaic-box'?mosaicScene:vaseScene} includeScene={proposal.includeMarketingScene} onSceneImageChange={sceneImage=>setProposal(current=>({...current,sceneImage}))} onIncludeSceneChange={includeMarketingScene=>setProposal(current=>({...current,includeMarketingScene}))}/>
            <label>اسم الصنف<input required value={proposal.name || ''} onChange={event=>setProposal({...proposal,name:event.target.value})}/></label>
            <label>المواصفات<textarea required value={proposal.details || ''} onChange={event=>setProposal({...proposal,details:event.target.value})}/></label>
            <label>السعر المقترح<input required type="number" min="1" value={proposal.price || ''} onChange={event=>setProposal({...proposal,price:event.target.value})}/></label>
          </form>
        </Modal>
      </main>
    </div>
  </div>;
}
