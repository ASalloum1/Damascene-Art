import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { useLang } from '../lib/lang';

type Around = { label: ReactNode; hint?: ReactNode; error?: ReactNode; optional?: boolean };
const LTR = new Set(['email', 'password', 'tel', 'url']);

/** What every field shares: its name above it, then a hint, then what is wrong with it. Read aloud with the field. */
export function useAround({ label, hint, error, optional }: Around, id?: string) {
  const { t } = useLang();
  const own = useId(), name = id ?? own;
  return {
    aria: { id: name, 'aria-invalid': error ? true as const : undefined, 'aria-describedby': [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(' ') || undefined },
    title: <label htmlFor={name}>{label}{optional && <small> {t('(اختياري)', '(optional)')}</small>}</label>,
    notes: <>{hint && <p className="field-hint" id={`${name}-hint`}>{hint}</p>}{error && <p className="field-error" id={`${name}-error`}><CircleAlert aria-hidden /> {error}</p>}</>,
  };
}

/** One line. A typed email, phone or password starts on the left in Arabic too; any other text follows its own first letter. */
export function Field({ label, hint, error, optional, id, className, type = 'text', value, dir, ...rest }: Around & ComponentProps<'input'>) {
  const { aria, title, notes } = useAround({ label, hint, error, optional }, id);
  const way = dir ?? (LTR.has(type) ? 'ltr' : value ? 'auto' : undefined);
  const input = { ...rest, ...aria, value, dir: way };
  return <div className={`field ${className ?? ''}`}>{title}{type === 'password' ? <Password {...input} /> : <input type={type} {...input} />}{notes}</div>;
}

/** Hidden until the eye is pressed, which stands at the right end in both languages. */
function Password(props: ComponentProps<'input'>) {
  const { t } = useLang();
  const [seen, setSeen] = useState(false);
  return (
    <span className="password" dir="ltr">
      <input {...props} type={seen ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" autoCorrect="off" />
      {/* Somebody who is typing stays in the field, and a phone keeps its keyboard open. */}
      <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => setSeen((was) => !was)} disabled={props.disabled} aria-pressed={seen} aria-label={t('أظهر كلمة المرور', 'Show the password')}>{seen ? <EyeOff aria-hidden /> : <Eye aria-hidden />}</button>
    </span>
  );
}

/** Many lines. It grows with what is written. `most` shows how much of the allowed length is used. */
export function Words({ label, hint, error, optional, id, className, value = '', most, dir, ...rest }: Around & ComponentProps<'textarea'> & { value?: string; most?: number }) {
  const { aria, title, notes } = useAround({ label, hint, error, optional }, id);
  return (
    <div className={`field ${className ?? ''}`}>{title}
      <textarea rows={4} {...rest} {...aria} value={value} maxLength={most ?? rest.maxLength} dir={dir ?? (value ? 'auto' : undefined)} />
      {most !== undefined && <small className="field-count"><bdi dir="ltr">{value.length} / {most}</bdi></small>}{notes}
    </div>
  );
}

export function Select({ label, hint, error, optional, id, className, children, ...rest }: Around & ComponentProps<'select'>) {
  const { aria, title, notes } = useAround({ label, hint, error, optional }, id);
  return <div className={`field ${className ?? ''}`}>{title}<span className="select"><select {...rest} {...aria}>{children}</select></span>{notes}</div>;
}

/** One of several, drawn as a card: the whole card is the control. Several with one `name` stand in a <fieldset className="choices">. */
export function Choice({ title, children, end, className, ...rest }: Omit<ComponentProps<'input'>, 'title'> & { title: ReactNode; end?: ReactNode }) {
  return <label className={`choice ${className ?? ''}`}><input type="radio" {...rest} /><span className="choice-words"><strong>{title}</strong>{children}</span>{end && <span className="choice-end">{end}</span>}</label>;
}
