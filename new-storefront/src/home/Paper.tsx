import type { CSSProperties, ReactNode } from 'react';
import { countries, type addressField, type countryField } from '../account/addressField';
import { ADDRESS_FIELD_WORDS, ADDRESSES_COPY } from '../account/words/addresses';
import { useLang } from '../lib/lang';
import { Field, Select, Words } from '../parts/Field';
import '../styles/addresses-paper.css';

/** How small the city must be written, so that its longest word stays on the label. */
const rootOf = (city: string) => Math.max(5, city.length * 0.62, ...city.split(/\s+/).map((word) => word.length)).toFixed(1);
/** The label of a parcel. */
export const Paper = ({ city, children }: { city: string; children: ReactNode }) => <div className="ad-paper" style={{ '--root': rootOf(city) } as CSSProperties}>{children}</div>;

/** An address as the courier reads it. */
export function Label({ of }: { of: { city: string; street: string; country: string; postalCode: string } }) {
  const { lang } = useLang();
  return (
    <Paper city={of.city}>
      <p className="ad-city"><bdi>{of.city}</bdi></p>
      <p className="ad-street"><bdi>{of.street}</bdi></p>
      <p className="ad-far"><span>{of.country}</span><span>{ADDRESSES_COPY[lang].zip} <b><bdi dir="ltr">{of.postalCode}</bdi></b></span></p>
    </Paper>
  );
}

type Typed = Parameters<typeof addressField>[0];
/** The same label while it is written, on /addresses and at the checkout: what is typed stands there at once as the courier will read it. */
export function LabelFields({ country, field, children }: { country: ReturnType<typeof countryField>; field: (name: Typed) => ReturnType<typeof addressField>; children: ReactNode }) {
  const { t, lang } = useLang();
  const { value: countryNow, label: countryName, ...rest } = country;
  // An example inside a field would look like something already written.
  const given = (name: Typed) => { const { placeholder, ...props } = field(name); return { ...props, hint: t(`مثلاً: ${placeholder}`, `For example: ${placeholder}`) }; };
  const { value: street, error: streetWrong, hint: streetHint, label: streetName, onChange: writeStreet, readOnly } = given('street');
  return (
    <Paper city={field('city').value}>
      {children}
      <Select {...rest} label={countryName} value={countryNow} className="ad-in-country"><option value="" disabled>{ADDRESS_FIELD_WORDS[lang].chooseCountry}</option>{countries(lang).map((one) => <option key={one.value} value={one.value}>{one.label}</option>)}</Select>
      <Field {...given('city')} className="ad-in-city" />
      {/* A long street stays in sight. It is one line for the courier, so Enter saves, as in the other fields. */}
      <Words name="street" autoComplete="street-address" label={streetName} hint={streetHint} error={streetWrong} value={street} readOnly={readOnly} required rows={1} className="ad-in-street" onChange={(event) => writeStreet({ target: { value: event.target.value.replace(/\s*\n\s*/g, ' ') } })} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
      <Field {...given('zip_code')} className="ad-in-code" />
    </Paper>
  );
}
