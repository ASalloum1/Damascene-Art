import { useId, useState } from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { Combobox } from '@base-ui/react/combobox';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import c from './controls.module.css';
import s from './PickField.module.css';
import SelectField from './SelectField.jsx';

/** Up to this many choices the eye finds one sooner than the keyboard, so the list stays the browser's own. */
const SHORT = 8;

const reads = (option, query, contains) => contains(option.label, query) || Boolean(option.find && contains(option.find, query));

/**
 * PickList — one choice from a long list: a button with the present choice, and under it the list with a search on top.
 * The library keeps the keys, the place on the screen and the focus.
 *
 * @param {Array<{value: string, label: string, note?: React.ReactNode, detail?: React.ReactNode, count?: number, find?: string}>} options —
 *   `note` stands beside the name, `detail` under it, `count` at the end; the search also reads `find`
 * @param {function} onChange — takes the value
 * @param {string} searchLabel — the name of the search
 * @param {function} empty — takes what was typed, gives the sentence for «nothing found»
 * @param {string} [clearLabel] — the name of the button that empties the choice; without it there is none
 * @param {string} [placeholder] — while nothing is chosen
 */
export function PickList({ id, options, value, onChange, searchLabel, empty, clearLabel, placeholder, disabled, describedBy, invalid, testId }) {
  const english = useAuthPreferences().preferences.language === 'en';
  const { contains } = Combobox.useFilter({ locale: english ? 'en' : 'ar' });
  const [query, setQuery] = useState('');
  const chosen = options.find((option) => option.value === value) ?? null;
  return (
    <Combobox.Root items={options} value={chosen} disabled={disabled} autoHighlight
      isItemEqualToValue={(option, other) => option.value === other.value}
      filter={(option, typed) => reads(option, typed, contains)}
      onInputValueChange={setQuery} onValueChange={(option) => { if (option) onChange(option.value); }}>
      <div className={s.box}>
        <Combobox.Trigger id={id} className={`${c.field} ${s.trigger}`} data-testid={testId} aria-describedby={describedBy} aria-invalid={invalid || undefined}>
          <span className={s.value} data-empty={!value || undefined}>{chosen ? <bdi>{chosen.label}</bdi> : placeholder}</span>
          {chosen?.note ? <span className={s.note}>{chosen.note}</span> : null}
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
        </Combobox.Trigger>
        {clearLabel && value && !disabled ? (
          <button type="button" className={s.clear} aria-label={clearLabel} onClick={(event) => { event.currentTarget.parentElement.firstElementChild.focus(); onChange(''); }}>
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <Combobox.Portal>
        <Combobox.Positioner className={s.positioner} align="start" sideOffset={6}>
          <Combobox.Popup className={s.popup} aria-label={searchLabel}>
            <div className={s.search}>
              <span className={c.searchBox}><Search size={16} strokeWidth={1.75} aria-hidden="true" /><Combobox.Input dir="auto" enterKeyHint="search" aria-label={searchLabel} placeholder={searchLabel} /></span>
            </div>
            <Combobox.Empty className={s.empty}>{empty(<bdi>{query}</bdi>)}</Combobox.Empty>
            <Combobox.List className={s.list}>
              {(option) => (
                <Combobox.Item key={option.value} value={option} className={s.item}>
                  <span className={s.words}>
                    <span><bdi>{option.label}</bdi>{option.note ? <> {option.note}</> : null}</span>
                    {option.detail ? <small>{option.detail}</small> : null}
                  </span>
                  {option.count == null ? null : <span className={s.count}><bdi dir="ltr">{Number(option.count).toLocaleString('en-US')}</bdi></span>}
                  <Combobox.ItemIndicator className={s.check}><Check size={16} strokeWidth={2} aria-hidden="true" /></Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

/** PickField — a choice with its name above it: the browser's own list while it is short, with a search inside once it is long. */
export default function PickField({ label, options, value, onChange, disabled, searchLabel, empty }) {
  const id = useId();
  if (options.length <= SHORT) return <SelectField label={label} options={options} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} />;
  return (
    <div className={c.group}>
      <label htmlFor={id} className={c.label}>{label}</label>
      <PickList id={id} options={options} value={value} onChange={onChange} disabled={disabled} searchLabel={searchLabel} empty={empty} />
    </div>
  );
}

/**
 * SuggestField — a field for any text that offers what is already known while one types.
 *
 * @param {string[]} suggestions
 * @param {function} onChange — takes the text
 */
export function SuggestField({ label, suggestions, value, onChange, error, hint, required, ...input }) {
  const id = useId();
  const english = useAuthPreferences().preferences.language === 'en';
  return (
    <div className={c.group}>
      <label htmlFor={id} className={c.label}>{label}{required ? <span className={c.required} aria-hidden="true"> *</span> : null}</label>
      {/* Escape closes the list. On a closed one the library would empty the field. */}
      <Autocomplete.Root items={suggestions} value={value} onValueChange={(text, { reason }) => { if (reason !== 'escape-key') onChange(text); }} locale={english ? 'en' : 'ar'} openOnInputClick>
        <Autocomplete.Input id={id} dir="auto" autoComplete="off" className={c.field} required={required} aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} {...input} />
        <Autocomplete.Portal>
          <Autocomplete.Positioner className={s.positioner} align="start" sideOffset={6}>
            <Autocomplete.Popup className={s.popup}>
              <Autocomplete.List className={s.list}>
                {(name) => <Autocomplete.Item key={name} value={name} className={s.item}><bdi>{name}</bdi></Autocomplete.Item>}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      {error ? <span id={`${id}-error`} className={c.error} role="alert">{error}</span> : hint ? <span id={`${id}-hint`} className={c.hint}>{hint}</span> : null}
    </div>
  );
}
