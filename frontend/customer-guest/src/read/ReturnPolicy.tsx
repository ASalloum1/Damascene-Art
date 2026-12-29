import { Link } from 'react-router';
import { useNoQuestions } from '../account/storeRating';
import { useLang } from '../lib/lang';
import { usePageSurface } from '../lib/surface';
import { Help } from '../parts/Help';
import { useReading } from '../reading/useReading';
import { READING } from '../reading/words/pages';
import { RETURNS } from '../reading/words/returns';
import '../styles/read.css';
import { ROSE } from './walls';

/** Who comes here holds the product in the hand. What decides is read in five seconds, in the policy's own words; the whole text follows. */
export function ReturnPolicy() {
  const { t } = useLang(), { title, texts } = useReading(READING.returns, RETURNS);
  useNoQuestions();
  usePageSurface(ROSE);
  const named = (id: string) => texts.find((one) => one.id === id)!.title;
  return (
    <div className="easy rd">
      <section className="rd-short" aria-labelledby="rd-title">
        <h1 id="rd-title">{title}</h1>
        <div className="rd-window">
          <p className="rd-case">{named('window')}</p>
          <p className="rd-days"><b>3</b> <span>{t('أيام', 'days')} <small>{t('من يوم الاستلام', 'from the day of delivery')}</small></span></p>
        </div>
        <div className="rd-facts">
          <h2>{named('change-of-mind')}</h2>
          <ul>
            <li>{t('أحضر المنتج إلى أي فرع خلال المهلة،', 'Bring the product to any branch within the return window,')}</li>
            <li>{t('غير مستعمل وبحالته الأصلية مع كل ملحقاته.', 'unused and in its original condition with all its parts.')}</li>
            <li>{t('يفحصه الفرع، وعند القبول تسترد ثمنه نقداً من الفرع. لا تُسترد تكلفة الشحن.', 'The branch inspects it and, if accepted, refunds the product price in cash. Shipping is not refunded.')}</li>
          </ul>
          <Link className="solid" to="/branches">{t('شاهد الفروع ومواعيدها', 'See the branches and their hours')}</Link>
        </div>
        <nav className="rd-other" aria-labelledby="rd-other">
          <p id="rd-other">{t('حالتك مختلفة؟ اقرأ:', 'Is your case different? Read:')}</p>
          <ul>{['damage', 'refused-delivery', 'cancellation', 'outside-syria'].map((id) => <li key={id}><Link className="link" to={`#${id}`}>{named(id)}</Link></li>)}</ul>
        </nav>
      </section>
      <div className="rd-parts">
        {texts.map((one) => (
          <section key={one.id} id={one.id} tabIndex={-1} aria-labelledby={`${one.id}-title`}>
            <h2 id={`${one.id}-title`}>{one.title}</h2>
            <p dir="auto">{one.text}</p>
          </section>
        ))}
      </div>
      <Help about={t('مرحباً، أريد أن أسأل عن إرجاع طلب.', 'Hello, I want to ask about returning an order.')}>{t('المنتج بين يديك ولا تعرف ماذا تفعل؟ اسألنا.', 'The product is in your hands and you do not know what to do? Ask us.')}</Help>
    </div>
  );
}
