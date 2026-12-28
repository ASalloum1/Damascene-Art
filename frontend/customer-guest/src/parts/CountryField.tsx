import { Combobox } from '@base-ui/react/combobox';
import { countryName, suggestedCountry } from '@shared/countries.mjs';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ADDRESS_FIELD_WORDS } from '../account/words/addresses';
import { counted, COUNTRIES } from '../lib/count';
import { countriesFrom, findCountries } from '../lib/countrySearch';
import { useLang } from '../lib/lang';
import { useMedia } from '../lib/media';
import { calm } from '../lib/near';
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

const GAP = 6, EDGE = 12, MOST = 440; // between the field and the list, under the list, and the height of a long list
/** The height that is free under the field. A phone's or a tablet's keyboard takes its part of it. */
const roomUnder = (field: HTMLElement) => { const free = window.visualViewport; return (free ? free.offsetTop + free.height : innerHeight) - EDGE - GAP - field.getBoundingClientRect().bottom; };
/** Brings the field up until a long list has room under it, with the field's name still in sight, and opens the list there. */
function makeRoom(field: HTMLElement, open: () => void) {
  const up = Math.min(MOST - roomUnder(field), field.getBoundingClientRect().top - 48, document.documentElement.scrollHeight - innerHeight - scrollY);
  if (up < 1) return open();
  if (calm()) { scrollBy({ top: up, behavior: 'instant' }); return open(); }
  const there = scrollY + up;
  const finish = () => { clearTimeout(late); document.removeEventListener('scrollend', arrived); open(); };
  const arrived = () => { if (Math.abs(scrollY - there) < 2) finish(); }; // not the end of an earlier movement
  const late = setTimeout(finish, 700); // stopped by the customer, or a browser without `scrollend`
  document.addEventListener('scrollend', arrived);
  scrollBy({ top: up, behavior: 'smooth' });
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
  const phone = useMedia('(max-width: 600px), (max-height: 500px) and (pointer: coarse)');
  const [open, setOpen] = useState(false), [typed, setTyped] = useState(''), [room, setRoom] = useState(MOST);
  const field = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null);
  const coming = useRef(false), touched = useRef(false);
  const show = (text: string) => {
    if (readOnly) return; // the address is being saved
    setTyped(text);
    const place = field.current;
    if (open || coming.current || !place) return;
    if (phone) { setOpen(true); return; }
    coming.current = true;
    makeRoom(place, () => { coming.current = false; setRoom(roomUnder(place)); setOpen(true); });
  };
  // After a touch the list has the focus and not its search field, so no keyboard comes up before somebody asks for it.
  const focusFirst = () => (touched.current ? list.current : search.current);
  useEffect(() => {
    if (!open || phone) return;
    // The keyboard of a tablet came up, or the window changed.
    const fit = () => { const place = field.current; if (place) makeRoom(place, () => setRoom(roomUnder(place))); };
    window.visualViewport?.addEventListener('resize', fit);
    return () => window.visualViewport?.removeEventListener('resize', fit);
  }, [open, phone]);
  const all = useMemo(() => countriesFrom(suggestedCountry(), lang), [lang]);
  const found = useMemo(() => findCountries(all, typed), [all, typed]);
  const nameOf = (code: string) => countryName(code, lang);
  // What is typed on the closed field goes to the search. Base UI would choose the first country with that letter, without a word:
  // the field has the focus when the form opens, so somebody who starts with the city would change their country.
  const typeToSearch = (event: Parameters<NonNullable<Combobox.Trigger.Props['onKeyDown']>>[0]) => {
    if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventBaseUIHandler();
    event.preventDefault();
    touched.current = false;
    show(open || coming.current ? typed + event.key : event.key);
  };
  return (
    <div className={`field ${className ?? ''}`}>{title}
      <Combobox.Root items={all} filteredItems={found} itemToStringLabel={nameOf} value={value || null} onValueChange={(code) => { if (code) onChange({ target: { value: code } }); }}
        inputValue={typed} onInputValueChange={setTyped} autoHighlight name={name} autoComplete={autoComplete} required={required} readOnly={readOnly} modal={phone} open={open} onOpenChange={(next, { reason }) => { if (next) show(''); else if (reason !== 'cancel-open') setOpen(false); /* the field may move away under a press */ }}>
        <Combobox.Trigger {...aria} ref={field} className="country" autoFocus={autoFocus} onKeyDown={typeToSearch} onPointerDown={(event) => { touched.current = event.pointerType === 'touch'; }}>
          {value && <Flag of={value} />}<span>{value ? nameOf(value) : ADDRESS_FIELD_WORDS[lang].chooseCountry}</span><ChevronDown aria-hidden />
        </Combobox.Trigger>
        <Combobox.Portal>
          <Combobox.Positioner className="country-place" data-page={phone || undefined} align="start" sideOffset={GAP} collisionPadding={EDGE} collisionAvoidance={{ side: 'none' }}
            ref={phone ? fillFreeScreen : undefined} style={{ '--room': `${room}px` } as CSSProperties}>
            <Combobox.Popup ref={list} className="country-list" aria-label={label} initialFocus={focusFirst}>
              {phone && <header><strong>{ADDRESS_FIELD_WORDS[lang].chooseCountry}</strong><button type="button" className="icon close-x" onClick={() => setOpen(false)} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button></header>}
              <div className="country-find"><Search aria-hidden /><Combobox.Input ref={search} aria-label={t('ابحث عن بلد', 'Search for a country')} placeholder={t('اكتب اسم البلد', 'Type the country')} autoComplete="off" enterKeyHint="done"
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
