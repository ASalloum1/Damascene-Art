import { Camera, ImageUp } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useLang } from '../lib/lang';
import { reload } from '../lib/load';
import { useMedia } from '../lib/media';
import { useSession } from '../lib/session';
import { useTitle } from '../lib/title';
import { Help } from '../parts/Help';
import { Failed } from '../parts/States';
import { useStepHistory } from '../requests/useStepHistory';
import { useAddress } from '../wish/Photo';
import { codeOf, repairs, trial } from './api';
import { Broken } from './Broken';
import { dropDraft, keepDraft, keptDraft, type Draft } from './draft';
import { Paint } from './Paint';
import { Screen, SendForm } from './parts';
import { placeOf, prepare, share } from './photo';
import { How, Past, Start } from './Start';
import { useRepairs } from './useRepairs';
import { useTable } from './table';

const EXAMPLE = '/repair/box.webp';
/** More than this and too little of the lid is left to work from. */
const TOO_MUCH = 0.4;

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
  const { t } = useLang(), { user } = useSession(), go = useNavigate(), [query] = useSearchParams();
  const mine = useRepairs(), [draft, setDraft] = useState<Draft | null>(null), [read, setRead] = useState(false);
  const first: Step = query.get('go') === 'photo' ? 1 : 0, [step, setStep] = useState<Step>(first), url = useAddress(draft?.photo ?? null), head = useRef<HTMLHeadingElement>(null);
  const customer = user!.id, limit = mine.leftToday === 0;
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
  const leave = (id: number) => { void dropDraft(customer); void reload('my'); way.restart(0, () => void go(`/repair/${id}`)); };

  let screen;
  if (step === 1) screen = <Photograph head={head} had={Boolean(draft)} onHad={() => on(limit ? 3 : 2)} onPhoto={(photo) => { keep({ ...photo, strokes: [], note: draft?.note ?? '' }); on(limit ? 3 : 2); }} />;
  else if (step === 2 && draft && url) screen = <Mark head={head} draft={draft} url={url} keep={keep} onDirect={() => on(3)} onDone={leave} />;
  else if (step === 3 && draft && url) screen = <Direct head={head} draft={draft} url={url} keep={keep} onDone={leave} />;
  else if (step > 1 && draft) screen = null;
  else {
    const begun = read && draft && !mine.waiting;
    screen = (
      <>
        <Start head={head} action={mine.waiting
          ? <Link className="solid" to={`/repair/${mine.waiting.id}`}>{t('شاهد أين وصلت صورتك', 'See where your photo is')}</Link>
          : <div className="rp-do"><button type="button" className="solid" onClick={() => on(begun ? limit ? 3 : 2 : 1)}>{begun ? t('أكمل ما بدأته', 'Go on with your photo') : limit ? t('أرسل صورة إلى المتجر', 'Send a photo to the store') : t('صوّر صندوقك', 'Photograph your box')}</button>{begun && <button type="button" className="outline" onClick={() => on(1)}>{t('ابدأ بصورة أخرى', 'Start with another photo')}</button>}</div>}>
          {mine.waiting && <p>{t('نحضّر صورتك السابقة الآن. حين تنتهي، تستطيع أن ترسل غيرها.', 'We are preparing your last photo. When it is done, you can send another.')}</p>}
          {!mine.waiting && limit && <p><strong>{t('حضّرنا لك 10 صور اليوم، وهذا حد اليوم.', 'We prepared 10 photos for you today, and that is the limit of a day.')}</strong> {t('عد غداً، أو أرسل صورة صندوقك إلى المتجر الآن من دون تحضير.', 'Come back tomorrow, or send the photo to the store now as it is.')}</p>}
        </Start>
        {mine.state === 'failed' && <div className="rp-pad"><Failed onRetry={mine.retry}>{t('لم نستطع تحميل صورك السابقة.', 'We could not load your earlier photos.')}</Failed></div>}
        <Past of={mine.all} /><How />
      </>
    );
  }
  return <div className="easy rp">{screen}<Help about={t('مرحباً، عندي صندوق موزاييك مكسور', 'Hello, I have a broken mosaic box')} /><div className="rp-pad" ref={trial} /></div>;
}

/** Step 1. One piece of advice, as a picture. */
function Photograph({ head, had, onHad, onPhoto }: { head: React.RefObject<HTMLHeadingElement | null>; had: boolean; onHad: () => void; onPhoto: (photo: { photo: Blob; width: number; height: number }) => void }) {
  const { t } = useLang(), touch = useMedia('(pointer: coarse)'), id = useId();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle'), [over, setOver] = useState(false), device = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  const take = (file?: File) => {
    if (!file || state === 'busy') return;
    setState('busy');
    prepare(file).then(onPhoto, (error: unknown) => { console.warn('Photograph: not a photo', error); setState('failed'); });
  };
  const chosen = (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ''; take(file); };
  const drop = { onDragOver: (event: DragEvent) => { event.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false), onDrop: (event: DragEvent) => { event.preventDefault(); setOver(false); take(event.dataTransfer.files[0]); } };
  const says = state === 'failed' ? id : undefined;
  return (
    <Screen at={1} head={head} title={t('صوّر غطاء الصندوق من فوق', 'Photograph the lid from above')}
      stage={<div className="rp-advice" data-over={over || undefined} {...drop}><img src={EXAMPLE} alt={t('مثال: صندوق مصوّر من فوق، ويظهر غطاؤه كله', 'An example: a box seen from above, with its whole lid in the picture')} width={1120} height={1400} /></div>}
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
      <p>{t('أظهر الغطاء كله في الصورة، والصندوق في الضوء، كما في هذا المثال.', 'Show the whole lid, with the box in good light, as in this example.')}</p>
    </Screen>
  );
}

type Working = { head: React.RefObject<HTMLHeadingElement | null>; draft: Draft; url: string; keep: (draft: Draft) => void; onDone: (id: number) => void };

/** Step 2. The broken place, under the customer's own finger. */
function Mark({ head, draft, url, keep, onDone, onDirect }: Working & { onDirect: () => void }) {
  const { t } = useLang(), field = useRef<HTMLDivElement>(null), id = useId();
  const [state, setState] = useState<'idle' | 'busy' | 'empty' | 'much' | 'limit' | 'other' | 'failed'>('idle'), { strokes, width, height, photo } = draft;
  const show = () => {
    if (state === 'busy') return;
    const part = share(strokes, width / height);
    if (part === 0 || part > TOO_MUCH) { setState(part ? 'much' : 'empty'); field.current?.scrollIntoView({ block: 'nearest' }); return; }
    setState('busy');
    placeOf(strokes, width, height).then((place) => repairs.add({ photo, place, width, height, prepare: true })).then((one) => onDone(one.id), (error: unknown) => {
      const code = codeOf(error);
      if (!code) console.error('Mark: not sent', error);
      setState(code === 'limit' ? 'limit' : code === 'busy' ? 'other' : 'failed');
    });
  };
  const problem = {
    empty: t('لم تلوّن شيئاً بعد. مرّر إصبعك فوق المكان المكسور في الصورة.', 'Nothing is painted yet. Move your finger over the broken place in the photo.'),
    much: t('لوّنت معظم الصورة، ونحتاج جزءاً سليماً من الغطاء. اضغط «تراجع» ولوّن الكسر وحده، أو أرسل الصورة إلى المتجر كما هي.', 'Most of the photo is painted, and we need a part of the lid that is whole. Press “Undo” and paint only the broken place, or send the photo to the store as it is.'),
    limit: t('حضّرنا لك 10 صور اليوم، وهذا حد اليوم. عد غداً، أو أرسل الصورة إلى المتجر كما هي.', 'We prepared 10 photos for you today, and that is the limit of a day. Come back tomorrow, or send the photo to the store as it is.'),
    other: t('ما زلنا نحضّر صورتك السابقة. انتظر حتى تنتهي ثم أعد المحاولة.', 'We are still preparing your last photo. Wait until it is done and try again.'),
    failed: t('لم تصل الصورة. تحقّق من الإنترنت ثم أعد المحاولة، فما لوّنته ما زال هنا.', 'The photo did not arrive. Check your connection and try again: what you painted is still here.'),
  }[state as 'empty'];
  return (
    <Screen at={2} head={head} title={t('لوّن مكان الكسر', 'Paint the broken place')}
      stage={<Paint url={url} ratio={width / height} strokes={strokes} field={field} onChange={(next) => { keep({ ...draft, strokes: next }); if (state !== 'busy') setState('idle'); }} />}
      foot={<>
        <button type="button" className="solid" onClick={show} aria-disabled={state === 'busy' || undefined} aria-describedby={problem ? id : undefined}>{state === 'busy' ? t('جارٍ الإرسال…', 'Sending…') : t('أظهر صندوقي مرمّماً', 'Show my box repaired')}</button>
        {problem && <p id={id} className="field-error" role="alert">{problem}</p>}
        <button type="button" className={state === 'much' || state === 'limit' ? 'outline' : 'link'} onClick={onDirect}>{state === 'much' || state === 'limit' ? t('أرسل الصورة إلى المتجر كما هي', 'Send the photo to the store as it is') : t('لا أستطيع التلوين، أشرح الكسر بالكلام', 'I cannot paint. I describe it in words')}</button>
      </>}>
      <p>{t('مرّر إصبعك فوق المكان المكسور أو الناقص حتى يغطيه اللون.', 'Move your finger over the place that is broken or missing, until the paint covers it.')}</p>
    </Screen>
  );
}

/** Straight to the store, without a picture of the result: for whoever cannot paint, and when the day's limit is reached. */
function Direct({ head, draft, url, keep, onDone }: Working) {
  const { t } = useLang(), { strokes, width, height, photo } = draft;
  const send = async (note: string) => {
    const one = await repairs.add({ photo, place: strokes.length ? await placeOf(strokes, width, height) : null, width, height, prepare: false, note });
    onDone(one.id);
  };
  return (
    <Screen at={3} head={head} title={t('أرسل الصورة إلى المتجر', 'Send the photo to the store')} stage={<Broken src={url} ratio={width / height} alt={t('صورة صندوقك', 'The photo of your box')} eager />} foot={<SendForm needed={!strokes.length} start={draft.note} onType={(note) => keep({ ...draft, note })} onSend={send} />}>
      <p>{t('يراها المتجر كما هي، من دون صورة لما بعد الترميم.', 'The store sees it as it is, without a picture of the repaired box.')}</p>
    </Screen>
  );
}
