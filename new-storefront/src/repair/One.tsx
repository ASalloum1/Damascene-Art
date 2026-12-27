import { ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useLang } from '../lib/lang';
import { reload } from '../lib/load';
import { useTitle } from '../lib/title';
import { Help } from '../parts/Help';
import { Failed, Waiting } from '../parts/States';
import { keepRequest } from '../requests/sentRequests';
import { useStepHistory } from '../requests/useStepHistory';
import { problemOf, repairs, type Repair } from './api';
import { Broken } from './Broken';
import { Corners } from './Corners';
import { Remove, Screen, Sent, SendForm } from './parts';
import { useTable } from './table';
import { keepRepair, useRepairs } from './useRepairs';
import { STILL_BUSY } from './words';

/** One photo of the customer, as far as it has come. */
export function One() {
  const { t } = useLang(), id = Number(useParams().id), mine = useRepairs(), one = mine.all.find((it) => it.id === id);
  useTitle(t('رمّم صندوقك', 'Repair your box'));
  useTable();
  return (
    <div className="easy rp">
      {one ? <Come key={one.id} one={one} large={mine.limits !== undefined && one.broken !== null && one.broken >= mine.limits.large} /> : mine.state === 'loading' ? <div className="rp-pad"><Waiting /></div> : mine.state === 'failed' ? <div className="rp-pad"><Failed onRetry={mine.retry}>{t('لم نستطع تحميل صورتك.', 'We could not load your photo.')}</Failed></div> : (
        <section className="rp-screen"><header className="rp-head"><h1>{t('لم نجد هذه الصورة', 'We could not find this photo')}</h1><p>{t('ربما حذفتها من قبل.', 'You may have deleted it.')}</p></header><div className="rp-foot"><Link className="solid" to="/repair">{t('إلى صفحة الترميم', 'To the repair page')}</Link></div></section>
      )}
      <Help about={t('مرحباً، عندي سؤال عن ترميم صندوق موزاييك', 'Hello, I have a question about repairing a mosaic box')} />
    </div>
  );
}

/** `large`: so much of the lid is broken that a picture is less certain. The engine can give up on a smaller place too. */
function Come({ one, large }: { one: Repair; large: boolean }) {
  const { t, lang } = useLang(), go = useNavigate(), head = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false), [failed, setFailed] = useState<'busy' | 'corners' | 'failed' | null>(null), [close, setClose] = useState(false), [middle, setMiddle] = useState<{ by: number; x: number; y: number } | null>(null);
  const ratio = one.width / one.height, name = t('صورة صندوقك', 'The photo of your box');
  const arrive = (to: number) => { setStep(to); requestAnimationFrame(() => { scrollTo(0, 0); head.current?.focus({ preventScroll: true }); }); return to; };
  const way = useStepHistory(0, (to) => arrive(one.request_id ? 0 : to));
  // The title of the next state takes the focus only when the customer was here to see it change.
  const was = useRef(one.status);
  useEffect(() => { if (was.current === one.status) return; was.current = one.status; head.current?.focus({ preventScroll: true }); }, [one.status]);
  useEffect(() => { middleOf(one.place_url).then(setMiddle, () => {}); }, [one.place_url]);

  const run = (work: Promise<Repair>) => {
    if (busy) return;
    setBusy(true); setFailed(null);
    work.then(keepRepair, (error: unknown) => {
      const problem = problemOf(error);
      if (problem === 'moved') return reload('my');
      if (!problem) console.error('Come: not done', error);
      setFailed(problem === 'busy' || problem === 'corners' ? problem : 'failed');
    }).finally(() => setBusy(false));
  };
  const photo = <Broken src={one.photo_url} place={one.place_url} ratio={ratio} alt={name} eager />;
  const remove = <Remove of={one} onGone={() => void go('/repair')}>{t('احذف الصورة', 'Delete the photo')}</Remove>;
  const toStore = (kind: 'solid' | 'outline' | 'link', text = t('أرسل الصورة إلى المتجر كما هي', 'Send the photo to the store as it is')) => <button type="button" className={kind} onClick={() => { way.push(1); arrive(1); }}>{text}</button>;
  const another = (kind: 'outline' | 'solid') => <Link className={kind} to="/repair?go=photo">{t('جرّب صورة أخرى', 'Try another photo')}</Link>;
  const trouble = failed && <p className="field-error" role="alert">{failed === 'busy' ? STILL_BUSY[lang] : failed === 'corners' ? t('لا نرى غطاءً بين هذه النقاط. حرّك كل نقطة إلى زاوية من زوايا الغطاء، ثم أعد المحاولة.', 'We see no lid between these points. Move each point to a corner of the lid, then try again.') : t('لم يصل ما أرسلته. تحقّق من الإنترنت ثم أعد المحاولة.', 'It did not arrive. Check your connection and try again.')}</p>;

  if (step === 2 && one.request_id) return <Sent request={one.request_id} src={one.photo_url} place={one.place_url} ratio={ratio} head={head} />;
  if (step === 1) {
    return (
      <Screen at={3} head={head} title={t('أرسلها إلى المتجر', 'Send it to the store')} stage={<Both of={one} ratio={ratio} />} foot={<SendForm needed={false} onSend={(note) => repairs.send(one.id, note).then((request) => { keepRepair({ ...one, request_id: request.id }); keepRequest(request); void reload('my'); way.restart(0); arrive(2); })} />}>
        <p>{one.result_url ? t('يصل إلى المتجر صورتك، ومكان الكسر، والتصوّر المقترح.', 'The store gets your photo, the broken place and the suggested picture.') : t('يصل إلى المتجر صورتك ومكان الكسر.', 'The store gets your photo and the broken place.')}</p>
      </Screen>
    );
  }
  switch (one.status) {
    case 'queued': case 'preparing': return (
      <Screen head={head} title={one.status === 'queued' ? t('صورتك في الدور', 'Your photo is in line') : t('نحضّر صورتك', 'We are preparing your photo')} stage={<>{photo}<i className="rp-cut" aria-hidden="true" /></>}
        foot={<><p className="rp-do"><Link className="solid" to="/shop">{t('تابع التصفح', 'Look around the shop')}</Link></p>{remove}</>}>
        <p role="status">{one.status === 'queued' ? t('نحضّر صورة وصلت قبلها، ثم تبدأ صورتك.', 'We are preparing a photo that came before it. Yours is next.') : t('قد يستغرق ذلك حتى 5 دقائق.', 'It can take up to 5 minutes.')}</p>
        <p>{t('لا داعي أن تنتظر هنا. تابع التصفح وسنخبرك في أعلى الشاشة حين تجهز، وتجدها دائماً في صفحة «الترميم».', 'You do not have to wait here. Look around, and a message at the top of the screen tells you when it is ready. You always find it on the page “Repair”.')}</p>
      </Screen>
    );
    case 'corners': return (
      <Screen head={head} title={t('أين زوايا الغطاء؟', 'Where are the corners of the lid?')} stage={<Corners url={one.photo_url} ratio={ratio} busy={busy} onDone={(corners) => run(repairs.corners(one.id, corners))} />} foot={<>{trouble}{toStore('link')}{remove}</>}>
        <p>{t('لم نستطع أن نجدها وحدنا. اختر شكل الغطاء، ثم المس زواياه.', 'We could not find them by ourselves. Choose the shape of the lid, then touch its corners.')}</p>
      </Screen>
    );
    case 'ready': return (
      <Screen wide head={head} title={t('هكذا قد يبدو صندوقك', 'This is how your box may look')} stage={<><Both of={one} ratio={ratio} close={close ? middle : null} />{middle && <button type="button" className="outline rp-closer" onClick={() => setClose(!close)}>{close ? <ZoomOut aria-hidden /> : <ZoomIn aria-hidden />} {close ? t('أظهر الصندوق كاملاً', 'Show the whole box') : t('قرّب مكان الكسر', 'Closer to the broken place')}</button>}</>}
        foot={<><p className="rp-do">{one.request_id ? <Link className="solid" to={`/orders?request=${one.request_id}`}>{t('تابع طلبك', 'Follow your request')}</Link> : toStore('solid', t('أرسلها إلى المتجر', 'Send it to the store'))}{another('outline')}</p>{remove}</>}>
        <p><strong>{t('تصوّر مقترح.', 'A suggested picture.')}</strong> {t('قد تختلف نتيجة الترميم الحقيقي عنه قليلاً.', 'The real repair can look a little different.')} {one.request_id ? t('أرسلته إلى المتجر، وسيرد عليك بالسعر.', 'You sent it to the store, and it answers with the price.') : t('إن أعجبك فأرسله إلى المتجر ليخبرك بالسعر.', 'If you like it, send it to the store to hear the price.')}</p>
        {large && <p>{t('المكان المكسور كبير، لذلك قد يختلف الترميم الحقيقي أكثر من المعتاد.', 'The broken place is large, so the real repair can differ more than usual.')}</p>}
      </Screen>
    );
    default: {
      const ours = one.status === 'failed';
      return (
        <Screen head={head} title={ours ? t('تعطّل التحضير عندنا', 'It failed on our side') : t('لم نستطع ترميمه بالصورة', 'We could not restore it in the picture')} stage={photo}
          foot={<>{one.request_id ? <p className="rp-do"><Link className="solid" to={`/orders?request=${one.request_id}`}>{t('تابع طلبك', 'Follow your request')}</Link></p> : <p className="rp-do">{ours ? <><button type="button" className="solid" aria-disabled={busy || undefined} onClick={() => run(repairs.retry(one.id))}>{busy ? t('جارٍ الإرسال…', 'Sending…') : t('حضّر الصورة مرة ثانية', 'Prepare the photo again')}</button>{toStore('outline')}</> : <>{toStore('solid')}{another('outline')}</>}</p>}{trouble}{remove}</>}>
          <p>{ours ? t('صورتك ومكان الكسر محفوظان، ولا تحتاج أن تبدأ من جديد.', 'Your photo and the broken place are kept. You do not have to start again.') : one.reason === 'place' ? large ? t('الجزء السليم من الغطاء صغير، فلا نعرف كيف كانت الزخرفة.', 'Too little of the lid is whole, so we cannot tell how the pattern was.') : t('المكان المكسور أكبر من أن نكمل زخرفته بالصورة.', 'The broken place is larger than we can complete in a picture.') : t('لم نستطع أن نميّز الزخرفة في هذه الصورة. تساعدنا صورة من فوق، في ضوء أفضل.', 'We could not make out the pattern in this photo. A photo from above, in better light, helps.')}</p>
          {!ours && !one.request_id && <p>{t('المتجر يستطيع أن يراه بنفسه ويخبرك بالسعر.', 'The store can look at it and tell you the price.')}</p>}
        </Screen>
      );
    }
  }
}

/** The two pictures. Beside each other or one over the other, whichever shows them larger. */
export function Both({ of, ratio, close }: { of: Repair; ratio: number; close?: { by: number; x: number; y: number } | null }) {
  const { t } = useLang();
  return (
    <div className="rp-pair" data-low={ratio > 1.05 || undefined}>
      <figure><Broken src={of.photo_url} place={of.place_url} ratio={ratio} close={close} alt={t('قبل: صورتك، ومكان الكسر معلّم عليها', 'Before: your photo, with the broken place marked')} eager /><figcaption>{of.result_url ? t('قبل', 'Before') : t('صورتك ومكان الكسر', 'Your photo and the broken place')}</figcaption></figure>
      {of.result_url && <figure><Broken src={of.result_url} ratio={ratio} close={close} alt={t('بعد: تصوّر مقترح للصندوق بعد الترميم', 'After: a suggested picture of the repaired box')} eager /><figcaption>{t('بعد', 'After')} <small>{t('تصوّر مقترح', 'A suggested picture')}</small></figcaption></figure>}
    </div>
  );
}

/** Where the painted place lies, and how close one can go so that it still fits. */
async function middleOf(address: string) {
  const image = new Image(); image.src = address; await image.decode();
  const w = 100, h = Math.max(1, Math.round((100 * image.naturalHeight) / image.naturalWidth)), canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ink = canvas.getContext('2d', { willReadFrequently: true })!; ink.drawImage(image, 0, 0, w, h);
  const px = ink.getImageData(0, 0, w, h).data; let [l, r, a, b] = [w, 0, h, 0];
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (px[(y * w + x) * 4 + 3] > 100) { l = Math.min(l, x); r = Math.max(r, x); a = Math.min(a, y); b = Math.max(b, y); }
  const by = Math.min(4, Math.max(1.6, 0.6 / Math.max((r - l + 1) / w, (b - a + 1) / h))), aim = (at: number) => Math.min(1, Math.max(0, (at * by - 0.5) / (by - 1)));
  return { by, x: aim((l + r + 1) / 2 / w), y: aim((a + b + 1) / 2 / h) };
}
