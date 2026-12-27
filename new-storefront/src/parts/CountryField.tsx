import { Combobox } from '@base-ui/react/combobox';
import { countryName, suggestedCountry } from '@shared/countries.mjs';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { ADDRESS_FIELD_WORDS } from '../account/words/addresses';
import { counted, COUNTRIES } from '../lib/count';
import { countriesFrom, findCountries } from '../lib/countrySearch';
import { useLang } from '../lib/lang';
import { useMedia } from '../lib/media';
import { useAround } from './Field';
import '../styles/country.css';

// Files of our own, one for each country (flags/LICENSE), and never inside the script.
const FLAGS = import.meta.glob<string>('./flags/*.svg', { eager: true, import: 'default', query: '?no-inline' });
const Flag = ({ of }: { of: string }) => <img className="flag" src={FLAGS[`./flags/${of}.svg`]} alt="" width={30} height={20} decoding="async" />;

const fetched = new Set<string>();
/** In the list a flag is fetched when its row comes into sight. The browser's own `loading="lazy"` fetched 68 of them at once. */
function RowFlag({ of }: { of: string }) {
  const [near, setNear] = useState(() => fetched.has(of));
  const watch = useCallback((place: HTMLElement | null) => {
    if (!place) return;
    const eye = new IntersectionObserver((seen) => { if (seen.some((one) => one.isIntersecting)) { fetched.add(of); setNear(true); } }, { root: place.closest('[role="listbox"]'), rootMargin: '110px 0px' });
    eye.observe(place);
    return () => eye.disconnect();
  }, [of]);
  return near ? <Flag of={of} /> : <span className="flag" ref={watch} />;
}

/** On a phone the list takes the part of the screen that the keyboard leaves free. */
function fillFreeScreen(place: HTMLElement | null) {
  const free = window.visualViewport;
  if (!place || !free) return;
  const fit = () => { place.style.setProperty('--free-top', `${free.offsetTop}px`); place.style.setProperty('--free-height', `${free.height}px`); };
  fit();
  free.addEventListener('resize', fit);
  free.addEventListener('scroll', fit);
  return () => { free.removeEventListener('resize', fit); free.removeEventListener('scroll', fit); };
}

type Props = {
  name: string; label: string; error?: string; className?: string; autoComplete: string; autoFocus?: boolean; required: boolean; readOnly: boolean;
  /** A code of the shared country list, or '' while nothing is chosen. */
  value: string; onChange: (event: { target: { value: string } }) => void;
};

/** The country of an address: a list with a search field, which finds Arabic and English names in both languages. */
export function CountryField({ name, label, error, className, autoComplete, autoFocus, required, readOnly, value, onChange }: Props) {
  const { t, lang } = useLang();
  const { aria, title, notes } = useAround({ label, error });
  const phone = useMedia('(max-width: 600px)');
  const [open, setOpen] = useState(false), [typed, setTyped] = useState('');
  const all = useMemo(() => countriesFrom(suggestedCountry(), lang), [lang]);
  const found = useMemo(() => findCountries(all, typed), [all, typed]);
  const nameOf = (code: string) => countryName(code, lang);
  // What is typed on the closed field goes to the search. Base UI would choose the first country with that letter, without a word:
  // the field has the focus when the form opens, so somebody who starts with the city would change their country.
  const typeToSearch = (event: Parameters<NonNullable<Combobox.Trigger.Props['onKeyDown']>>[0]) => {
    if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventBaseUIHandler();
    event.preventDefault();
    if (readOnly) return;
    setTyped(open ? typed + event.key : event.key);
    setOpen(true);
  };
  return (
    <div className={`field ${className ?? ''}`}>{title}
      <Combobox.Root items={all} filteredItems={found} itemToStringLabel={nameOf} value={value || null} onValueChange={(code) => { if (code) onChange({ target: { value: code } }); }}
        inputValue={typed} onInputValueChange={setTyped} autoHighlight name={name} autoComplete={autoComplete} required={required} readOnly={readOnly} modal={phone} open={open} onOpenChange={(next) => { if (next) setTyped(''); setOpen(next); }}>
        <Combobox.Trigger {...aria} className="country" autoFocus={autoFocus} onKeyDown={typeToSearch}>
          {value && <Flag of={value} />}<span>{value ? nameOf(value) : ADDRESS_FIELD_WORDS[lang].chooseCountry}</span><ChevronDown aria-hidden />
        </Combobox.Trigger>
        <Combobox.Portal>
          <Combobox.Positioner className="country-place" align="start" sideOffset={6} collisionPadding={12} ref={phone ? fillFreeScreen : undefined}>
            <Combobox.Popup className="country-list" aria-label={label}>
              {phone && <header><strong>{ADDRESS_FIELD_WORDS[lang].chooseCountry}</strong><button type="button" className="icon" onClick={() => setOpen(false)} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button></header>}
              <div className="country-find"><Search aria-hidden /><Combobox.Input aria-label={t('ابحث عن بلد', 'Search for a country')} placeholder={t('اكتب اسم البلد', 'Type the country')} autoComplete="off" enterKeyHint="done"
                onKeyDown={(event) => { if (event.key === 'Enter' && !found.length) event.preventBaseUIHandler(); /* nothing to choose: the list stays open */ }} /></div>
              <Combobox.Status className="sr">{typed && found.length > 0 && counted(found.length, lang, COUNTRIES, ['country', 'countries'])}</Combobox.Status>
              <Combobox.Empty>{!found.length && <p className="country-none">{t('لا يوجد في القائمة بلد بهذا الاسم. جرّب اسمه بالعربية أو بالإنجليزية.', 'No country in the list has this name. Try its name in Arabic or in English.')}</p>}</Combobox.Empty>
              <Combobox.List>
                {(code: string) => <Combobox.Item key={code} value={code}><RowFlag of={code} /><span>{nameOf(code)}</span><Combobox.ItemIndicator><Check aria-hidden /></Combobox.ItemIndicator></Combobox.Item>}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      {notes}
    </div>
  );
}
