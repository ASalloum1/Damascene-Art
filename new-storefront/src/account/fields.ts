/**
 * Everything one field needs: `<Field {...form.field('email')} />` with parts/Field. `label`, `hint`, `error` and
 * `optional` are said around the field, the rest belongs to the <input>. While something is being saved, the field is
 * read-only and not disabled, so it keeps the focus.
 */
export type FieldProps = {
  name: string; label: string; hint?: string; error?: string; optional?: boolean; placeholder?: string;
  value: string; onChange: (event: { target: { value: string } }) => void;
  type?: 'email' | 'tel' | 'password'; inputMode?: 'numeric'; dir?: 'ltr'; autoComplete: string;
  required: boolean; readOnly: boolean; autoFocus?: boolean;
};
