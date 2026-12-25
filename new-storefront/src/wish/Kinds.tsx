import type { RefObject } from 'react';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { surfaceStyle, useSurface } from '../lib/surface';
import { Relief } from '../parts/Relief';
import type { CustomOrdering } from '../requests/useCustomOrder';
import { REQUEST_COPY } from '../requests/words/request';

/** One, or many: what is not made yet is only carved. */
export function Kinds({ title, question, buttonFor }: { title: RefObject<HTMLHeadingElement | null>; question: string; buttonFor: CustomOrdering['kindButton'] }) {
  const { t, lang } = useLang();
  const words = REQUEST_COPY[lang], { data } = useLoad('pieces', shop.all);
  const shown = data?.filter((one) => one.images[0]) ?? [], one = shown[0]?.images[0], many = shown.find((piece) => piece.category?.id !== shown[0]?.category?.id)?.images[0] ?? one;
  const first = useSurface(one), second = useSurface(many);
  return (
    <>
      <h1 ref={title} tabIndex={-1} className="wr-question">{question}</h1>
      <div className="wr-kinds">
        <button {...buttonFor('custom')} className="wr-kind ground" style={surfaceStyle(first)}>
          <span className="wr-kind-one">{one && <Relief src={one} eager />}</span>
          <span className="wr-kind-words"><strong>{t('واحد كما تصفه', 'One, as you describe it')}</strong><b>{words.customName}</b><span>{words.customChoiceMeaning}</span></span>
        </button>
        <button {...buttonFor('wholesale')} className="wr-kind ground" style={surfaceStyle(second)}>
          <span className="wr-kind-many">{many && Array.from({ length: 9 }, (_, i) => <Relief key={i} src={many} eager />)}</span>
          <span className="wr-kind-words"><strong>{t('كمية لمؤسستك', 'Many, for your organization')}</strong><b>{words.wholesaleName}</b><span>{words.wholesaleChoiceMeaning} {words.wholesaleAudience}</span></span>
        </button>
      </div>
      <p className="wr-account">{words.needsAccount}</p>
    </>
  );
}
