import { useAuthPreferences } from '../../authPreferencesContext.js';
import { RestorationVariantContext, VARIANTS, restorationVariant } from './variant.js';
import s from './RestorationLook.module.css';

/**
 * Shows the special requests page in one look of variant.js, with a bar to switch between them
 * while the address names one. Removed with variant.js.
 */
export default function RestorationLook({ variant, onVariant, children }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const look = restorationVariant(variant);
  return (
    <RestorationVariantContext value={look}>
      {children}
      {variant ? (
        <div className={s.space}>
          <div className={s.bar} role="group" aria-label={english ? 'Design options' : 'خيارات التصميم'}>
            {Object.entries(VARIANTS).map(([id, names]) => (
              <button key={id} type="button" aria-pressed={id === look} onClick={() => onVariant(id)}>
                <bdi>{id.toUpperCase()}</bdi>
                {' '}
                {names[english ? 1 : 0]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </RestorationVariantContext>
  );
}
