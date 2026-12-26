import { CircleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { LabelFields, Paper, Written } from '../home/Paper';
import { ADDRESSES_COPY } from '../account/words/addresses';
import { useLang } from '../lib/lang';
import type { useCheckout } from '../orders/useCheckout';

const FIRST = 3;
/** The saved addresses, each on its sheet of paper: the chosen one is picked up from the table. A new one is written on such a sheet. */
export function Where({ address: { saved, another, problem, writing } }: { address: ReturnType<typeof useCheckout>['address'] }) {
  const { t, lang } = useLang();
  // Somebody with many addresses sees the newest and the chosen one first.
  const [all, setAll] = useState(saved.length <= FIRST + 1), list = useRef<HTMLFieldSetElement>(null);
  const shown = all ? saved : saved.filter(({ control }, at) => at < FIRST || control.checked), hidden = saved.length - shown.length;
  const showAll = () => { setAll(true); requestAnimationFrame(() => list.current?.querySelectorAll('input')[shown.length]?.focus()); };
  return (
    <>
      {problem && <Trouble>{problem}</Trouble>}
      {saved.length > 0 && (
        <fieldset ref={list} className="by-places">
          <legend className="sr">{t('أين نوصل طلبك؟', 'Where does your order go?')}</legend>
          {shown.map(({ id, city, street, country, postalCode, control }) => (
            <label key={id} className="by-place"><Paper as="span"><input type="radio" {...control} /><Written of={{ city, street, country, postalCode }} /></Paper></label>
          ))}
          {hidden > 0 && <button type="button" className="link by-more" onClick={showAll}>{t('اعرض بقية عناويني', 'Show my other addresses')} ({hidden})</button>}
          <label className="by-place"><Paper as="span"><input type="radio" {...another} /><span className="ad-line ad-city">{t('عنوان آخر', 'Another address')}</span><span className="ad-line">{t('تكتبه هنا ونحفظه في حسابك.', 'You write it here and we keep it in your account.')}</span></Paper></label>
        </fieldset>
      )}
      {writing && <><div className="ad-form"><LabelFields country={writing.country} field={writing.field}><h3>{ADDRESSES_COPY[lang].newAddress}</h3></LabelFields></div>{writing.problem && <Trouble>{writing.problem}</Trouble>}</>}
    </>
  );
}

export const Trouble = ({ children }: { children: React.ReactNode }) => <div className="trouble" role="alert"><CircleAlert aria-hidden /><div>{children}</div></div>;
