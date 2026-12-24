import { lazy, Suspense } from 'react';
import { MapPinOff, MapPinX } from 'lucide-react';
import InputField from '../../components/ui/InputField.jsx';
import wb from '../../../../shared/DailyWorkbench.module.css';
import { parsePoint } from './branchVisit.js';
import s from './StoresManagement.module.css';

const BranchMap = lazy(() => import('../../../../shared/BranchMap.jsx'));

export default function BranchFields({ en, dark, form, errors, updateField }) {
  const point = parsePoint(form.coordinates);
  const days = en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const field = name => ({ name, value: form[name], error: errors[name], onChange: event => updateField(name, event.target.value) });
  return <>
    <div className={s.visit}>
      <h3>{en ? 'Branch location' : 'موقع الفرع'}</h3>
      <p>{en ? 'Click the map, drag the pin or paste coordinates from Google Maps.' : 'اضغط على الخريطة، اسحب الدبوس أو الصق الإحداثيات من Google Maps.'}</p>
      <div className={s.minimap}>
        <Suspense fallback={null}><BranchMap en={en} dark={dark} point={point} onPlace={value => updateField('coordinates', value)}/></Suspense>
      </div>
      <div className={s.coordinates}>
        <InputField label={en ? 'Latitude, longitude' : 'خط العرض، خط الطول'} dir="ltr" autoComplete="off"
          placeholder={en ? 'e.g. 33.513, 36.301' : 'مثال: 33.513، 36.301'} {...field('coordinates')}/>
        {/* Owner 2026-12-21: the staff secondary button (#165), not a plain chip. */}
        <button type="button" className={wb.secondaryBtn} disabled={!form.coordinates} onClick={() => updateField('coordinates', '')}>
          <MapPinX size={16} aria-hidden="true"/>{en ? 'Clear' : 'مسح الموقع'}
        </button>
      </div>
      {!form.coordinates.trim() && <p className={s.warning} role="status"><MapPinOff size={16} aria-hidden="true"/>
        {en ? 'Without a location, this branch won’t appear on Our branches.' : 'لا يوجد موقع، لذلك لن يظهر الفرع في صفحة الفروع'}</p>}
      <h3>{en ? 'Opening hours' : 'ساعات الدوام'}</h3>
      <div className={s.hours}>
        <InputField type="time" dir="ltr" label={en ? 'Opens' : 'الفتح'} {...field('opens')} required/>
        <InputField type="time" dir="ltr" label={en ? 'Closes' : 'الإغلاق'} {...field('closes')} required/>
      </div>
      <fieldset className={s.days}>
        <legend>{en ? 'Weekly days off' : 'أيام العطلة الأسبوعية'}</legend>
        {[6, 0, 1, 2, 3, 4, 5].map(day => {
          const off = form.off.includes(day);
          return <button key={day} name={day === 6 ? 'off' : undefined} type="button" aria-pressed={off}
            onClick={() => updateField('off', off ? form.off.filter(d => d !== day) : [...form.off, day])}>{days[day]}</button>;
        })}
      </fieldset>
      {errors.off && <p className={s.error} role="alert">{errors.off}</p>}
    </div>
  </>;
}
