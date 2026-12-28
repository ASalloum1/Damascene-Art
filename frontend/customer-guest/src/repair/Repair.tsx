import { Camera, ImageUp } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useLang } from '../lib/lang';
import { reload } from '../lib/load';
import { useMedia } from '../lib/media';
import { useSession } from '../lib/session';
import { useTitle } from '../lib/title';
import { Help } from '../parts/Help';
import { Failed } from '../parts/States';
import { keepRequest, type CustomerRequest } from '../requests/sentRequests';
import { useStepHistory } from '../requests/useStepHistory';
import { useAddress } from '../wish/Photo';
import { problemOf, repairs, type Limits, type Problem, type Repair as Photo } from './api';
import { Broken } from './Broken';
import { dropDraft, keepDraft, keptDraft, newKey, type Draft } from './draft';
import { FromAbove } from './FromAbove';
import { Does } from './Kit';
import { Paint } from './Paint';
import { Screen, SendForm } from './parts';
import { placeOf, prepare, share } from './photo';
import type { Tool } from '../parts/shapes';
import { How, Past, Start } from './Start';
import { keepRepair, useRepairs } from './useRepairs';
import { useTable } from './table';
import { dayIsOver, STILL_BUSY } from './words';

/** Somebody who is not signed in sees everything that the page does, and why it asks for an account. */
export function Guest() {
  const { t } = useLang(), head = useRef<HTMLHeadingElement>(null);
  useTitle(t('رمّم صندوقك', 'Repair your box'));
  useTable();
  return (
    <div className="easy rp">
      <Start head={head} action={<Link className="solid" to="/login" state={{ from: '/repair?go=photo' }}>{t('سجّل الدخول وصوّر صندوقك', 'Sign in and photograph your box')}</Link>}><p>{t('نحفظ صورتك في حسابك حتى تجدها حين تجهز، لذلك تسجّل الدخول أولاً ثم تعود إلى هنا.', 'We keep the photo in your account, so that you find it when it is ready. That is why you sign in first, and then come back here.')}</p></Start>
      <How /><Help />
    </div>
  );
}

type Step = 0 | 1 | 2 | 3;
export function Repair() {
  const { t, lang } = useLang(), { user } = useSession(), go = useNavigate(), [query] = useSearchParams();
  const mine = useRepairs(), [draft, setDraft] = useState<Draft | null>(null), [read, setRead] = useState(false);
  const first: Step = query.get('go') === 'photo' ? 1 : 0, [step, setStep] = useState<Step>(first), url = useAddress(draft?.photo ?? null), head = useRef<HTMLHeadingElement>(null);
  const customer = user!.id, limit = mine.limits?.left_today === 0;
  useTitle(t('رمّم صندوقك', 'Repair your box'));
  useTable();

  useEffect(() => { let live = true; void keptDraft(customer).then((kept) => { if (live) { if (kept) setDraft(kept); setRead(true); } }); return () => { live = false; }; }, [customer]);
  const keep = (next: Draft) => { setDraft(next); void keepDraft(customer, next); };

  // A step takes the focus when it stands there: the photo's own address comes a moment after the step.
  const arriving = useRef(false), stands = step < 2 || Boolean(url);
  useEffect(() => { if (arriving.current && stands) { arriving.current = false; scrollTo(0, 0); head.current?.focus({ preventScroll: true }); } }, [step, stands]);
  const arrive = (to: Step) => { arriving.current = true; setStep(to); return to; };
  const way = useStepHistory(first, (to) => arrive(to > 1 && !draft ? 1 : (to as Step)));
  const on = (to: Step) => { way.push(to); arrive(to); };
  const leave = (to: string) => { void dropDraft(customer); void reload('my'); way.restart(0, () => void go(to)); };

  let screen;
  if (step === 1) screen = <Photograph head={head} had={Boolean(draft)} onHad={() => on(limit ? 3 : 2)} onPhoto={(photo) => { keep({ ...photo, strokes: [], open: false, note: draft?.note ?? '', key: newKey() }); on(limit ? 3 : 2); }} />;
  else if (step === 2 && draft && url) screen = <Mark head={head} draft={draft} url={url} keep={keep} limits={mine.limits} onDirect={() => on(3)} onDone={(one) => { keepRepair(one); leave(`/repair/${one.id}`); }} />;
  else if (step === 3 && draft && url) screen = <Direct head={head} draft={draft} url={url} keep={keep} onDone={(request) => { keepRequest(request); leave(`/repair/sent/${request.id}`); }} />;
  else if (step > 1 && draft) screen = null;
  else {
    const begun = read && draft && !mine.waiting;
    screen = (
      <>
        <Start head={head} action={mine.waiting
          ? <Link className="solid" to={`/repair/${mine.waiting.id}`}>{t('شاهد أين وصلت صورتك', 'See where your photo is')}</Link>
          : <div className="rp-do"><button type="button" className="solid" onClick={() => on(begun ? limit ? 3 : 2 : 1)}>{begun ? t('أكمل ما بدأته', 'Go on with your photo') : limit ? t('أرسل صورة إلى المتجر', 'Send a photo to the store') : t('صوّر صندوقك', 'Photograph your box')}</button>{begun && <button type="button" className="outline" onClick={() => on(1)}>{t('ابدأ بصورة أخرى', 'Start with another photo')}</button>}</div>}>
          {mine.waiting && <p>{t('نحضّر صورتك السابقة الآن. حين تنتهي، تستطيع أن ترسل غيرها.', 'We are preparing your last photo. When it is done, you can send another.')}</p>}
          {!mine.waiting && limit && <p><strong>{dayIsOver(mine.limits, lang)}</strong> {t('عد غداً، أو أرسل صورة صندوقك إلى المتجر الآن من دون تحضير.', 'Come back tomorrow, or send the photo to the store now as it is.')}</p>}
        </Start>
        {mine.state === 'failed' && <div className="rp-pad"><Failed onRetry={mine.retry}>{t('لم نستطع تحميل صورك السابقة.', 'We could not load your earlier photos.')}</Failed></div>}
        <Past of={mine.all} /><How />
      </>
    );
  }
  return <div className="easy rp">{screen}<Help about={t('مرحباً، عندي صندوق موزاييك مكسور', 'Hello, I have a broken mosaic box')} /></div>;
}

/** Step 1. One piece of advice, as a drawing. */
function Photograph({ head, had, onHad, onPhoto }: { head: React.RefObject<HTMLHeadingElement | null>; had: boolean; onHad: () => void; onPhoto: (photo: { photo: Blob; width: number; height: number }) => void }) {
  const { t } = useLang(), touch = useMedia('(pointer: coarse)'), id = useId();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle'), [over, setOver] = useState(false), device = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  const take = (file?: File) => {
    if (!file || state === 'busy') return;
    setState('busy');
    // The next step needs it, and the photo takes a moment too.
    void import('./Scene').catch(() => undefined);
    prepare(file).then(onPhoto, (error: unknown) => { console.warn('Photograph: not a photo', error); setState('failed'); });
  };
  const chosen = (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ''; take(file); };
  const drop = { onDragOver: (event: DragEvent) => { event.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false), onDrop: (event: DragEvent) => { event.preventDefault(); setOver(false); take(event.dataTransfer.files[0]); } };
  const says = state === 'failed' ? id : undefined;
  return (
    <Screen at={1} head={head} title={t('صوّر غطاء الصندوق من فوق', 'Photograph the lid from above')}
      stage={<div className="rp-advice" data-over={over || undefined} {...drop}><FromAbove /></div>}
      foot={<>
        <input ref={device} type="file" accept="image/*" hidden onChange={chosen} /><input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={chosen} />
        <p className="rp-do">
          {touch && <button type="button" className="solid" aria-disabled={state === 'busy' || undefined} aria-describedby={says} onClick={() => camera.current?.click()}><Camera aria-hidden /> {t('التقط صورة', 'Take a photo')}</button>}
          <button type="button" className={touch ? 'outline' : 'solid'} aria-disabled={state === 'busy' || undefined} aria-describedby={says} onClick={() => device.current?.click()}><ImageUp aria-hidden /> {touch ? t('اختر من صورك', 'Choose from your photos') : t('اختر صورة من جهازك', 'Choose a photo from your computer')}</button>
        </p>
        {had && <button type="button" className="link" onClick={onHad}>{t('أكمل بالصورة التي اخترتها', 'Go on with the photo that you chose')}</button>}
        {state === 'busy' && <p role="status">{t('نفتح صورتك…', 'Opening your photo…')}</p>}
        {state === 'failed' && <p id={id} className="field-error" role="alert">{t('لم نستطع فتح هذا الملف. اختر صورة أخرى، أو صوّر الصندوق من جديد.', 'We could not open this file. Choose another photo, or photograph the box again.')}</p>}
      </>}>
      <p>{t('ضع الصندوق في مكان مضيء، وأمسك هاتفك فوقه، وأظهر الغطاء كله داخل الصورة.', 'Put the box in good light, hold your phone above it, and keep the whole lid inside the picture.')}</p>
    </Screen>
  );
}

type Working = { head: React.RefObject<HTMLHeadingElement | null>; draft: Draft; url: string; keep: (draft: Draft) => void };

/** Step 2. The broken place, painted by the customer. */
function Mark({ head, draft, url, keep, limits, onDone, onDirect }: Working & { limits?: Limits; onDone: (one: Photo) => void; onDirect: () => void }) {
  const { t, lang } = useLang(), field = useRef<HTMLDivElement>(null), id = useId();
  // After a reload a shape can still be moved, so its tool is the chosen one. Otherwise it is the brush.
  const [tool, setTool] = useState<Tool>(() => (draft.open && draft.strokes.at(-1)?.kind) || 'brush');
  const [state, setState] = useState<'idle' | 'sending' | 'failed' | Exclude<Problem, 'corners' | 'moved'>>('idle'), { strokes, width, height, photo } = draft;
  const show = () => {
    if (state === 'sending') return;
    const part = share(strokes, width / height);
    // More than `most`, and too little of the lid is left to work from.
    if (part === 0 || part > (limits?.most ?? 1)) { setState(part ? 'much' : 'empty'); field.current?.scrollIntoView({ block: 'nearest' }); return; }
    setState('sending');
    placeOf(strokes, width, height).then((place) => repairs.add(photo, place)).then(onDone, (error: unknown) => {
      const problem = problemOf(error);
      if (!problem) console.error('Mark: not sent', error);
      setState(!problem || problem === 'corners' || problem === 'moved' ? 'failed' : problem);
    });
  };
  const problem = {
    empty: t('لا شيء ملوّن في الصورة. لوّن المكان المكسور بالأداة التي تناسبك.', 'Nothing in the photo is painted. Paint the broken place with the tool that suits you.'),
    much: t('لوّنت معظم الصورة، ونحتاج جزءاً سليماً من الغطاء. أزل اللون الزائد بالممحاة أو بزر «تراجع» حتى يبقى فوق الكسر وحده، أو أرسل الصورة إلى المتجر كما هي.', 'Most of the photo is painted, and we need a part of the lid that is whole. Take away the paint that is too much with the eraser or with “Undo”, until only the broken place is covered, or send the photo to the store as it is.'),
    limit: `${dayIsOver(limits, lang)} ${t('عد غداً، أو أرسل الصورة إلى المتجر كما هي.', 'Come back tomorrow, or send the photo to the store as it is.')}`,
    busy: STILL_BUSY[lang],
    failed: t('لم تصل الصورة. تحقّق من الإنترنت ثم أعد المحاولة، فما لوّنته ما زال هنا.', 'The photo did not arrive. Check your connection and try again: what you painted is still here.'),
  }[state as 'empty'];
  return (
    <Screen at={2} head={head} title={t('لوّن مكان الكسر', 'Paint the broken place')}
      stage={<Paint url={url} ratio={width / height} strokes={strokes} open={Boolean(draft.open)} field={field} tool={tool} onTool={(next) => { setTool(next); if (draft.open) keep({ ...draft, open: false }); }} onChange={(next, open) => { keep({ ...draft, strokes: next, open }); if (state !== 'sending') setState('idle'); }} />}
      foot={<>
        <button type="button" className="solid" onClick={show} aria-disabled={state === 'sending' || undefined} aria-describedby={problem ? id : undefined}>{state === 'sending' ? t('جارٍ الإرسال…', 'Sending…') : t('أظهر صندوقي مرمّماً', 'Show my box repaired')}</button>
        {problem && <p id={id} className="field-error" role="alert">{problem}</p>}
        <button type="button" className={state === 'much' || state === 'limit' ? 'outline' : 'link'} onClick={onDirect}>{state === 'much' || state === 'limit' ? t('أرسل الصورة إلى المتجر كما هي', 'Send the photo to the store as it is') : t('لا أستطيع التلوين، أشرح الكسر بالكلام', 'I cannot paint. I describe it in words')}</button>
      </>}>
      <Does tool={tool} />
    </Screen>
  );
}

/** Straight to the store, without a picture of the result: for whoever cannot paint, and when the day's limit is reached. */
function Direct({ head, draft, url, keep, onDone }: Working & { onDone: (request: CustomerRequest) => void }) {
  const { t } = useLang(), { strokes, width, height, photo, key } = draft;
  // The eraser may have taken away all that was painted.
  const painted = useMemo(() => share(strokes, width / height) > 0, [strokes, width, height]);
  const send = async (note: string) => {
    onDone(await repairs.ask({ photo, place: painted ? await placeOf(strokes, width, height) : null, note, key }));
  };
  return (
    <Screen at={3} head={head} title={t('أرسل الصورة إلى المتجر', 'Send the photo to the store')} stage={<Broken src={url} ratio={width / height} alt={t('صورة صندوقك', 'The photo of your box')} eager />} foot={<SendForm needed={!painted} start={draft.note} onType={(note) => keep({ ...draft, note })} onSend={send} />}>
      <p>{t('يراها المتجر كما هي، من دون صورة لما بعد الترميم.', 'The store sees it as it is, without a picture of the repaired box.')}</p>
    </Screen>
  );
}
