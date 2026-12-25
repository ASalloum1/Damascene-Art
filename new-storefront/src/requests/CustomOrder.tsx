import { ArrowLeft, ArrowRight, CircleAlert } from 'lucide-react';
import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { useLocation } from 'react-router';
import { ApiError, shop } from '../lib/api';
import { refusedField } from '../lib/answer';
import { nameOf, useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { PageHead } from '../parts/States';
import '../styles/requests.css';
import { Details } from './Details';
import { askedLines, checkStep, emptyForm, LAST_STEP, newLine, sendRequest, troubleOf, type RequestForm, type RequestKind, type RequestLine, type SentRequest, type Troubles } from './lines';
import { Lines } from './Lines';
import { Review } from './Review';
import { forgetScene, pictureFile, sceneHandedOver, type Scene } from './scene';
import { Sent } from './Sent';
import { Steps } from './Steps';
import { useStepHistory } from './useStepHistory';
import { REQUEST_COPY } from './words/request';

/** Each kind has its own form, so changing the kind and back keeps what was typed in both. */
type Draft = { kind: RequestKind | ''; custom: RequestForm; wholesale: RequestForm; fromScene: boolean };
/** What each customer typed and did not send, until this tab is closed: another page and back does not lose it. */
const drafts = new Map<number, Draft>();

function begin(customer: number, search: string): { draft: Draft; scene: Scene | null; step: number } {
  const query = new URLSearchParams(search), wholesale = query.get('type') === 'wholesale';
  const kept = drafts.get(customer) ?? { kind: '' as const, custom: emptyForm('custom'), wholesale: emptyForm('wholesale'), fromScene: false };
  const asked = wholesale ? [] : askedLines(query);
  // A scene left from an earlier visit has nothing to do with products that were asked for.
  const scene = asked.length ? null : sceneHandedOver();
  if (!asked.length && !scene) return { draft: { ...kept, kind: wholesale ? 'wholesale' : kept.kind }, scene, step: wholesale ? 1 : 0 };
  const lines = asked.length ? asked : [newLine('custom', { description: scene!.prompt })];
  return { draft: { ...kept, kind: 'custom', custom: { ...emptyForm('custom'), lines }, fromScene: false }, scene, step: 1 };
}

/** A custom order and a wholesale request: `?type=wholesale`, or `?product=42,7&quantity=3,1` for products that are sold out. */
export function CustomOrder() {
  const { search } = useLocation();
  const { user } = useSession();
  return user && <Request key={search} customer={user.id} search={search} />;
}

function Request({ customer, search }: { customer: number; search: string }) {
  const { t, lang } = useLang();
  const words = REQUEST_COPY[lang];
  const say = useToast();
  const [start] = useState(() => begin(customer, search));
  const [draft, setDraft] = useState(start.draft);
  const [step, setStep] = useState(start.step);
  const [troubles, setTroubles] = useState<Troubles>({});
  const [sending, setSending] = useState<'no' | 'busy' | 'refused'>('no');
  const [sent, setSent] = useState<SentRequest | null>(null);
  const form = useRef<HTMLFormElement>(null), title = useRef<HTMLHeadingElement>(null), clicks = useRef(0);
  const { kind } = draft, wholesale = kind === 'wholesale', values = wholesale ? draft.wholesale : draft.custom;
  useTitle(wholesale ? words.wholesaleTitle : words.customTitle);
  useEffect(() => { if (!sent) drafts.set(customer, draft); }, [customer, draft, sent]);
  useEffect(forgetScene, []);

  const setForm = useCallback((of: RequestKind, change: (form: RequestForm) => RequestForm) => setDraft((now) => ({ ...now, [of]: change(now[of]) })), []);
  const settle = useCallback((fields: string[]) => setTroubles((now) => (fields.some((field) => now[field]) ? Object.fromEntries(Object.entries(now).filter(([field]) => !fields.includes(field))) : now)), []);
  // A change also takes away the sentence about the whole step, until the step is checked again.
  const [checked, setChecked] = useState(false);
  const setLines = (change: (lines: RequestLine[]) => RequestLine[], ...settled: string[]) => { setForm(kind || 'custom', (now) => ({ ...now, lines: change(now.lines) })); settle(settled); setChecked(false); };

  // The scene's picture becomes the photo, unless the customer has chosen one by then.
  useEffect(() => {
    if (!start.scene) return;
    const leaving = new AbortController();
    pictureFile(start.scene.url, leaving.signal, 'scene-reference').then((file) => {
      if (file && !leaving.signal.aborted) setDraft((now) => (now.custom.photo ? now : { ...now, custom: { ...now.custom, photo: file }, fromScene: true }));
    }, (error: unknown) => { if (!leaving.signal.aborted) console.error('CustomOrder: the picture of the scene did not arrive', error); });
    return () => leaving.abort();
  }, [start]);

  const load = useCallback((lines: RequestLine[], left?: AbortSignal) => lines.forEach(({ key, asked }) => {
    if (!asked) return;
    // By now the customer may have chosen something on this line, or taken it off, or chosen this product on another line: a product has one line.
    const update = (fields: Partial<RequestLine>) => setForm('custom', (now) => ({
      ...now, lines: fields.product && now.lines.some((line) => line.key !== key && line.product?.id === fields.product!.id)
        ? now.lines.filter((line) => line.key !== key || line.choice) : now.lines.map((line) => (line.key === key && !line.choice ? { ...line, ...fields } : line)),
    }));
    shop.piece(asked.id).then((product) => { if (!left?.aborted) { update({ choice: 'product', product }); settle([`${key}.product`]); } }, (error: unknown) => {
      if (left?.aborted) return;
      const status = error instanceof ApiError ? error.status : 0;
      console.error('CustomOrder.load: a sold-out product did not arrive', { product: asked.id, status });
      update({ asked: { ...asked, status: status === 404 || status === 422 ? 'gone' : 'failed' } }); // a hidden product, or one that no longer exists
    });
  }), [setForm, settle]);
  useEffect(() => {
    const leaving = new AbortController();
    load(start.draft.custom.lines.filter((line) => !line.choice && line.asked?.status === 'loading'), leaving.signal);
    return () => leaving.abort();
  }, [start, load]);
  const missing = draft.custom.lines.filter((line) => !line.choice && line.asked && line.asked.status !== 'loading'), again = missing.filter((line) => line.asked!.status === 'failed');
  const askAgain = () => {
    form.current?.querySelector<HTMLElement>(`[data-line='${again[0].key}'] [aria-haspopup]`)?.focus(); // the pressed button goes away
    setLines((lines) => lines.map((line) => (line.asked?.status === 'failed' ? { ...line, asked: { ...line.asked, status: 'loading' } } : line)));
    load(again);
  };

  const show = (next: number) => {
    setStep(next); setSending('no'); setTroubles({}); setChecked(false); // what a step still misses is said on that step only
    requestAnimationFrame(() => title.current?.focus());
  };
  const refuse = (found: Troubles) => { setTroubles(found); setChecked(true); focusFirstInvalid(form); };
  const history = useStepHistory(step, (to) => {
    if (sent) return to;
    if (sending === 'busy') return step;
    // Forward asks for what "Next" asks for, so no step is passed over unfinished.
    for (let at = step; at < to; at += 1) {
      if (!kind) return step;
      const found = checkStep(values, kind, at);
      if (troubleOf(found)) { if (at !== step) show(at); refuse(found); return at; }
    }
    show(to);
    return to;
  });
  const goTo = (next: number) => {
    if (next < step) { history.back(step - next, next, () => show(next)); return; }
    history.push(next);
    show(next);
  };

  const send = async (of: RequestKind) => {
    setSending('busy');
    try {
      const request = await sendRequest(values, of);
      drafts.delete(customer);
      setSent(request);
      history.restart(0, () => requestAnimationFrame(() => scrollTo({ top: 0, behavior: 'instant' }))); // Back leaves the page from here instead of opening the sent form again
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0, photo = refusedField(error, ['photo']) !== null;
      console.error('CustomOrder.send: the request was not sent', { kind: of, status });
      setSending(status === 422 && !photo ? 'refused' : 'no');
      if (status !== 422 || photo) say({ text: photo ? words.photoError : words.sendError, kind: 'error' });
    }
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const second = clicks.current > 1; // the send button takes the place of "Next": the second press of a double click must not send
    clicks.current = 0;
    if (!kind || step === 0 || sending === 'busy') return;
    if (step === LAST_STEP) { if (!second) void send(kind); return; }
    const found = checkStep(values, kind, step);
    if (troubleOf(found)) refuse(found);
    else goTo(step + 1);
  };
  const startAgain = () => {
    setDraft({ kind: '', custom: emptyForm('custom'), wholesale: emptyForm('wholesale'), fromScene: false });
    setSent(null); setStep(0); setSending('no'); setTroubles({});
    history.restart(0);
    requestAnimationFrame(() => title.current?.focus());
  };

  const labels = wholesale ? [words.stepType, words.stepWholesaleItems, words.stepWholesaleDetails, words.stepReview] : [words.stepType, words.stepCustomProduct, words.stepCustomBudget, words.stepReview];
  const said = [
    wholesale ? words.wholesaleType : words.customType,
    values.lines.map((line) => <span key={line.key}><bdi>{line.product ? nameOf(line.product, lang) : words.otherProduct}</bdi> × {line.quantity}</span>),
    null, // the review beside it says the rest
  ];
  const [Next, Back] = lang === 'ar' ? [ArrowLeft, ArrowRight] : [ArrowRight, ArrowLeft];
  const trouble = checked ? troubleOf(troubles) : sending === 'refused' ? 'reviewFields' : null;
  return (
    <div className="page rq">
      <PageHead title={wholesale ? words.wholesaleTitle : words.customTitle}>{wholesale ? words.wholesaleSubtitle : words.customSubtitle}</PageHead>
      {sent ? <Sent request={sent} onAgain={startAgain} /> : (
        <div className="rq-in">
          <Steps labels={labels} step={step} said={step === LAST_STEP ? [] : said} />
          <form ref={form} noValidate onSubmit={submit} onClickCapture={(event) => { clicks.current = event.detail; }}>
            <div className="rq-title">
              <h2 ref={title} tabIndex={-1}><span className="sr">{words.stepOf(step + 1, labels.length)}: </span>{step === 0 ? words.typeQuestion : labels[step]}</h2>
              {step === LAST_STEP && <p>{words.reviewIntro}</p>}
            </div>
            {trouble && <p className="trouble" role="alert"><CircleAlert aria-hidden /> {words[trouble]}</p>}
            {step === 0 && <Kinds chosen={kind} onChoose={(next) => { setDraft((now) => ({ ...now, kind: next })); goTo(1); }} />}
            {step === 1 && kind === 'custom' && missing.length > 0 && (
              <div className="rq-missing" role="alert"><p><strong>{words.askedErrorTitle(missing.length)}</strong></p><p>{words.askedErrorHint}</p>{again.length > 0 && <button type="button" className="outline" onClick={askAgain}>{t('إعادة المحاولة', 'Try again')}</button>}</div>
            )}
            {step === 1 && kind && <Lines key={kind} kind={kind} lines={values.lines} troubles={troubles} onLines={setLines} />}
            {step === 2 && kind && <Details kind={kind} form={values} troubles={troubles} fromScene={!wholesale && draft.fromScene} onField={(field, value) => {
              setForm(kind, (now) => ({ ...now, [field]: value }));
              if (field === 'photo') setDraft((now) => ({ ...now, fromScene: false }));
              settle([field, ...(field === 'customizations' ? ['notes'] : [])]); setChecked(false);
            }} />}
            {step === LAST_STEP && kind && <Review kind={kind} form={values} labels={labels} disabled={sending === 'busy'} onEdit={goTo} />}
            {(step === 0 || step === LAST_STEP) && <p className="rq-account">{step === 0 ? words.typeSignedIn : words.sendAsAccount}</p>}
            {step > 0 && (
              <div className="rq-go">
                <button type="button" className="outline" onClick={() => goTo(step - 1)} disabled={sending === 'busy'}><Back aria-hidden /> {words.back}</button>
                <button className="solid" disabled={sending === 'busy'}>{step < LAST_STEP ? <>{words.next} <Next aria-hidden /></> : sending === 'busy' ? words.sending : wholesale ? words.sendWholesale : words.sendCustom}</button>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}

/** The two kinds as buttons, not radios: a press goes on, and pressing the chosen one again must do that too. */
function Kinds({ chosen, onChoose }: { chosen: RequestKind | ''; onChoose: (kind: RequestKind) => void }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], Go = lang === 'ar' ? ArrowLeft : ArrowRight;
  const arrows = (event: KeyboardEvent<HTMLElement>) => {
    if (!event.key.startsWith('Arrow')) return;
    event.preventDefault();
    [...event.currentTarget.querySelectorAll('button')].find((button) => button !== document.activeElement)?.focus();
  };
  return (
    <div className="rq-kinds" role="group" aria-label={words.typeQuestion} onKeyDown={arrows}>
      {([['custom', words.choiceCustomTitle, words.choiceCustomBody], ['wholesale', words.choiceWholesaleTitle, words.choiceWholesaleBody]] as const).map(([kind, name, body]) => (
        <button key={kind} type="button" aria-pressed={chosen === kind} onClick={() => onChoose(kind)}><span className="rq-row-words"><strong>{name}</strong><span>{body}</span></span><Go aria-hidden /></button>
      ))}
    </div>
  );
}
