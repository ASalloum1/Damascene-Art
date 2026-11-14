// Preserved approved intake creation dialog and photo upload, hosted by the products prototype.
import { ArrowLeft } from 'lucide-react';
import Modal from '../components/ui/Modal.jsx';
import PrototypePhotoUpload from './PrototypePhotoUpload.jsx';
import MarketingSceneDraftPrototype from './MarketingSceneDraftPrototype.jsx';
import { prototypePhoto } from './productRequestPrototypePhotos.js';
import { formatCurrency } from '../utils/formatters.js';
import styles from './ProductIntakeCardsPrototype.module.css';
import vaseScene from '../assets/marketing-vase-scene-prototype.png';
export default function ProductIntakeDialogPrototype({ open, setOpen, draft, setDraft, selected, role, submit }) {
 const location = role === 'branch' ? 'الميدان' : role === 'online' ? 'الأونلاين' : draft.location;
 const change = (field,value) => setDraft(current => ({...current,[field]:value}));
 return (            <Modal isOpen={open} onClose={()=>setOpen(false)} title={draft.kind==='new' ? 'إضافة صنف جديد' : 'إضافة دفعة لصنف موجود'} size="lg" footer={<div className={styles.formFooter}><span>{role==='branch' ? 'طلب للمراجعة، الرصيد يتغيّر بعد الاعتماد' : 'إضافة مباشرة إلى الموقع المحدّد'}</span><button type="submit" form="intake-card-form" className={styles.primary}>{role==='branch' ? 'إرسال طلب الإضافة' : 'إضافة واعتماد مباشرة'}<ArrowLeft size={17}/></button></div>}>
              <form id="intake-card-form" className={styles.form} onSubmit={submit}>
                {draft.kind==='existing' && selected && <div className={styles.summary}><img src={prototypePhoto(selected)} alt={selected.name}/><div><h3>{selected.name}</h3><p>{selected.id} · {formatCurrency(selected.price)}</p><p>{selected.details}</p></div></div>}
                {draft.kind==='new' && <>
                  <PrototypePhotoUpload image={draft.image} required onChange={image=>setDraft(current=>({...current,image,sceneImage:'',includeMarketingScene:false}))}/>
                  <MarketingSceneDraftPrototype sourceImage={draft.image} sceneImage={draft.sceneImage} sampleScene={vaseScene} includeScene={draft.includeMarketingScene} onSceneImageChange={sceneImage=>change('sceneImage',sceneImage)} onIncludeSceneChange={includeMarketingScene=>change('includeMarketingScene',includeMarketingScene)}/>
                  <label>اسم الصنف<input required value={draft.name} onChange={event=>change('name',event.target.value)}/></label><label>المادة والمواصفات<textarea required rows="3" value={draft.details} onChange={event=>change('details',event.target.value)}/></label><label>السعر المقترح<input required type="number" min="1" value={draft.price} onChange={event=>change('price',event.target.value)}/></label>
                </>}
                <div className={styles.fields}><label>الكمية الواردة<input type="number" min="1" step="1" required value={draft.quantity} onChange={event=>change('quantity',event.target.value)}/></label><label>موقع الكمية{role==='stores' ? <select value={draft.location} onChange={event=>change('location',event.target.value)}><option>الميدان</option><option>باب توما</option><option>المستودع</option></select> : <input readOnly value={location}/>}</label></div>
              </form>
            </Modal>
 );
}
