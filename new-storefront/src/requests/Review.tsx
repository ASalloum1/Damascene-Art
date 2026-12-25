import { Fragment, type ReactNode } from 'react';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import type { RequestForm, RequestKind } from './lines';
import { LinesReview } from './Lines';
import { saidIn, type Said } from './names';
import { REQUEST_COPY } from './words/request';

type Props = { kind: RequestKind; form: RequestForm; labels: string[]; disabled: boolean; onEdit: (step: number) => void };
/** The whole request on one sheet, as it will be sent. */
export function Review({ kind, form, labels, disabled, onEdit }: Props) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang];
  const value = ({ field, amount, text }: Said): ReactNode => {
    if (amount !== undefined) return <><Money amount={amount} />{text && ` ${text}`}</>;
    if (text === undefined) return <span className="rq-soft">{words.notProvided}</span>;
    if (field === 'orgType' || field === 'customizations') return text;
    return field === 'notes' ? <span className="rq-wish" dir="auto">{text}</span> : <bdi dir={field === 'phone' ? 'ltr' : undefined}>{text}</bdi>;
  };
  const head = (step: number) => <div className="rq-review-head"><h3>{labels[step]}</h3><button type="button" className="link" onClick={() => onEdit(step)} disabled={disabled} aria-label={words.editStep(labels[step])}>{words.edit}</button></div>;
  return (
    <div className="panel rq-review">
      <section>{head(1)}<LinesReview lines={form.lines} /></section>
      <section>{head(2)}<dl>{saidIn(form, kind, lang).map((said) => <Fragment key={said.field}><dt>{said.label}</dt><dd>{value(said)}</dd></Fragment>)}</dl></section>
    </div>
  );
}
