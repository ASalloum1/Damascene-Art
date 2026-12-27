import { usesPostalCode } from '@shared/countries.mjs';
import type { ReactNode } from 'react';
import { countries, type addressField, type countryField } from '../account/addressField';
import { ADDRESS_FIELD_WORDS, ADDRESSES_COPY } from '../account/words/addresses';
import { useLang } from '../lib/lang';
import { Field, Select, Words } from '../parts/Field';
import '@fontsource/aref-ruqaa/arabic-400.css';
import '@fontsource/aref-ruqaa/latin-400.css';
import '../styles/addresses-paper.css';

/** A sheet of the writing pad. Inside a <label> it is made of spans. */
export const Paper = ({ as: Tag = 'div', children }: { as?: 'div' | 'span'; children: ReactNode }) => <Tag className="ad-sheet"><Tag className="ad-paper">{children}</Tag></Tag>;

/** An address written by hand, one part on each line. Without a postal code nothing is said about one. */
export function Written({ of }: { of: { city: string; street: string; country: string; postalCode: string | null } }) {
  const { lang } = useLang();
  return (
    <>
      <span className="ad-line ad-city"><bdi>{of.city}</bdi></span>
      <span className="ad-line"><bdi>{of.street}</bdi></span>
      <span className="ad-line ad-far"><bdi>{of.country}</bdi>{of.postalCode && <span>{ADDRESSES_COPY[lang].zip} <b><bdi dir="ltr">{of.postalCode}</bdi></b></span>}</span>
    </>
  );
}

type Typed = Parameters<typeof addressField>[0];
/** The same sheet while the address is typed, on /addresses and at the checkout. */
export function LabelFields({ country, field, children }: { country: ReturnType<typeof countryField>; field: (name: Typed) => ReturnType<typeof addressField>; children: ReactNode }) {
  const { t, lang } = useLang();
  const { value: countryNow, label: countryName, ...rest } = country;
  // An example inside a field would look like something already written.
  const given = (name: Typed) => { const { placeholder, ...props } = field(name); return { ...props, hint: t(`مثلاً: ${placeholder}`, `For example: ${placeholder}`) }; };
  const { value: street, error: streetWrong, hint: streetHint, label: streetName, onChange: writeStreet, readOnly } = given('street');
  return (
    <Paper>
      {children}
      <Select {...rest} label={countryName} value={countryNow} className="ad-in-country"><option value="" disabled>{ADDRESS_FIELD_WORDS[lang].chooseCountry}</option>{countries(lang).map((one) => <option key={one.value} value={one.value}>{one.label}</option>)}</Select>
      <Field {...given('city')} className="ad-in-city" />
      {/* A long street stays in sight. It is one line for the courier, so Enter saves, as in the other fields. */}
      <Words name="street" autoComplete="street-address" label={streetName} hint={streetHint} error={streetWrong} value={street} readOnly={readOnly} required rows={1} className="ad-in-street" onChange={(event) => writeStreet({ target: { value: event.target.value.replace(/\s*\n\s*/g, ' ') } })} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
      {usesPostalCode(countryNow) && <Field {...given('zip_code')} className="ad-in-code" />}
    </Paper>
  );
}
