import { CircleAlert } from 'lucide-react';
import { useId, type ComponentProps, type ReactNode, type RefObject } from 'react';

/**
 * One of the two things a picture needs. Empty, its button is the whole slot (`ask`); with a `picture`, it stands under
 * it (`change`). It is one and the same button, so the focus stays on it when the slot is filled.
 */
export function Slot({ title, picture, name, ask, change, control, onPress, off, beside, hint, error, ...rest }: {
  title: string; picture: ReactNode; name?: string; ask: ReactNode; change: string; control: RefObject<HTMLButtonElement | null>; onPress: () => void; off: boolean; beside?: ReactNode; hint?: ReactNode; error?: string;
} & Omit<ComponentProps<'section'>, 'title'>) {
  const id = useId();
  return (
    <section className="rm-slot" aria-labelledby={`${id}-title`} {...rest}>
      <h2 id={`${id}-title`}>{title}</h2>
      {picture && <div className="rm-frame">{picture}</div>}
      {name && <strong><bdi>{name}</bdi></strong>}
      <button type="button" ref={control} className={picture ? 'link' : 'rm-ask-for'} data-wrong={error ? true : undefined} aria-disabled={off || undefined} aria-describedby={[error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined} onClick={onPress}>{picture ? change : ask}</button>
      {error && <p className="field-error" id={`${id}-error`} role="alert"><CircleAlert aria-hidden /> {error}</p>}
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
      {beside}
    </section>
  );
}
