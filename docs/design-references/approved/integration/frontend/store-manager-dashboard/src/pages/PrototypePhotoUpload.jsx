import { ImagePlus } from 'lucide-react';
import styles from './ProductIntakeCardsPrototype.module.css';

export default function PrototypePhotoUpload({ image, onChange, required = false, label = 'صورة الصنف' }) {
  return <label className={styles.upload}>
    {image ? <img src={image} alt="معاينة صورة الصنف"/> : <ImagePlus size={30}/>}
    <span>{label}</span>
    <input aria-label={label} type="file" accept="image/*" required={required} onChange={event=>{
      const file=event.target.files?.[0];
      if(file){const reader=new FileReader();reader.onload=()=>onChange(reader.result);reader.readAsDataURL(file);}
    }}/>
  </label>;
}
