import { Fragment, type ReactNode } from 'react';
import { calendarDay } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { customizationName, organizationName } from './Details';
import type { RequestForm, RequestKind } from './lines';
import { LinesReview } from './Lines';
import { REQUEST_COPY } from './words/request';

type Props = { kind: RequestKind; form: RequestForm; labels: string[]; disabled: boolean; onEdit: (step: number) => void };
/** The whole request on one sheet, as it will be sent. */
export function Review({ kind, form, labels, disabled, onEdit }: Props) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], nothing = <span className="rq-soft">{words.notProvided}</span>;
  const photo: [string, ReactNode] = [words.photoLabel, form.photo ? <bdi>{form.photo.name}</bdi> : nothing];
  const rows: [string, ReactNode][] = kind === 'custom' ? [[words.budget, <Money amount={Number(form.budget)} />], photo] : [
    [words.orgName, <bdi>{form.orgName}</bdi>],
    [words.orgType, organizationName(form.orgType, lang)],
    [words.phone, <bdi dir="ltr">{form.phone}</bdi>],
    [words.deliveryCity, <bdi>{form.city}</bdi>],
    [words.deliveryDate, form.date ? <bdi>{calendarDay(form.date, lang)}</bdi> : nothing],
    [words.wholesaleBudget, form.budget ? <><Money amount={Number(form.budget)} /> {form.basis === 'unit' ? words.basisSuffixUnit : words.basisSuffixTotal}</> : nothing],
    [words.customizations, form.customizations.map((one) => customizationName(one, lang)).join(lang === 'ar' ? '، ' : ', ') || words.none],
    ...(form.customizations.includes('other') ? [[words.customizationOtherNote, <span className="rq-wish" dir="auto">{form.notes}</span>] as [string, ReactNode]] : []),
    photo,
  ];
  const head = (step: number) => <div className="rq-review-head"><h3>{labels[step]}</h3><button type="button" className="link" onClick={() => onEdit(step)} disabled={disabled} aria-label={words.editStep(labels[step])}>{words.edit}</button></div>;
  return (
    <div className="panel rq-review">
      <section>{head(1)}<LinesReview lines={form.lines} /></section>
      <section>{head(2)}<dl>{rows.map(([label, value]) => <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}</dl></section>
    </div>
  );
}
