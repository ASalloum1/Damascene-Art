import { ArrowLeft, ArrowRight, CircleAlert } from 'lucide-react';
import { useLang } from '../lib/lang';
import { PageHead } from '../parts/States';
import '../styles/requests.css';
import { Details } from './Details';
import { LAST_STEP } from './lines';
import { Lines } from './Lines';
import { kindName, productNameOf } from './names';
import { Review } from './Review';
import { Sent } from './Sent';
import { Steps } from './Steps';
import { useCustomOrder, useRequestAddress, type CustomOrdering } from './useCustomOrder';
import { REQUEST_COPY } from './words/request';

/** A custom order and a wholesale request. See useCustomOrder.ts. */
export function CustomOrder() {
  const { customer, search } = useRequestAddress();
  return customer !== null && <Request key={search} customer={customer} search={search} />;
}

function Request({ customer, search }: { customer: number; search: string }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang];
  const { sent, startAgain, step, stepNames, stepTitle, goTo, kind, wholesale, kindButton, form, products, missing, set, setCustomization, problem, trouble, photoFromScene, busy, formProps, title } = useCustomOrder(customer, search);
  const said = [
    kindName(wholesale ? 'wholesale' : 'custom', lang),
    form.lines.map((line) => <span key={line.key}><bdi>{productNameOf(line, lang)}</bdi> × {line.quantity}</span>),
    null, // the review beside it says the rest
  ];
  const [Next, Back] = lang === 'ar' ? [ArrowLeft, ArrowRight] : [ArrowRight, ArrowLeft];
  return (
    <div className="page rq">
      <PageHead title={wholesale ? words.wholesaleTitle : words.customTitle}>{wholesale ? words.wholesaleIntro : words.customIntro}</PageHead>
      {sent ? <Sent request={sent} title={title} onAgain={startAgain} /> : (
        <div className="rq-in">
          <Steps labels={stepNames} step={step} said={step === LAST_STEP ? [] : said} />
          <form {...formProps}>
            <div className="rq-title">
              <h2 ref={title} tabIndex={-1}><span className="sr">{words.stepOf(step + 1, stepNames.length)}: </span>{stepTitle}</h2>
              {step === LAST_STEP && <p>{words.reviewIntro}</p>}
            </div>
            {trouble && <p className="trouble" role="alert"><CircleAlert aria-hidden /> {trouble}</p>}
            {step === 0 && <Kinds kindButton={kindButton} />}
            {missing && (
              <div className="rq-missing" role="alert"><p><strong>{words.productsFailed(missing.count)}</strong></p><p>{words.productsFailedHint}</p>{missing.askAgain && <button type="button" className="outline" onClick={missing.askAgain}>{words.tryAgain}</button>}</div>
            )}
            {step === 1 && kind && <Lines kind={kind} products={products} />}
            {step === 2 && kind && <Details kind={kind} form={form} problem={problem} fromScene={photoFromScene} onField={set} onCustomization={setCustomization} />}
            {step === LAST_STEP && kind && <Review kind={kind} form={form} labels={stepNames} disabled={busy} onEdit={goTo} />}
            {(step === 0 || step === LAST_STEP) && <p className="rq-account">{step === 0 ? words.needsAccount : words.sendAsAccount}</p>}
            {step > 0 && (
              <div className="rq-go">
                <button type="button" className="outline" onClick={() => goTo(step - 1)} disabled={busy}><Back aria-hidden /> {words.back}</button>
                <button className="solid" disabled={busy}>{step < LAST_STEP ? <>{words.next} <Next aria-hidden /></> : busy ? words.sending : wholesale ? words.sendWholesale : words.sendCustom}</button>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}

/** The two kinds as buttons, not radios: a press goes on, and pressing the chosen one again must do that too. */
function Kinds({ kindButton }: Pick<CustomOrdering, 'kindButton'>) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], Go = lang === 'ar' ? ArrowLeft : ArrowRight;
  return (
    <div className="rq-kinds" role="group" aria-label={words.kindQuestion}>
      {([['custom', words.customChoice, words.customChoiceMeaning], ['wholesale', words.wholesaleChoice, words.wholesaleChoiceMeaning]] as const).map(([kind, name, body]) => (
        <button key={kind} {...kindButton(kind)}><span className="rq-row-words"><strong>{name}</strong><span>{body}</span></span><Go aria-hidden /></button>
      ))}
    </div>
  );
}
