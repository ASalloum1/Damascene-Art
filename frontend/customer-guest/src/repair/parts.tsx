import { useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { reload } from '../lib/load';
import { Ask } from '../parts/Dialog';
import { Words } from '../parts/Field';
import { repairs } from './api';
import { Broken } from './Broken';

/** The three steps, by number and by name. What is done or being done is in ink, what is still to come is carved. */
export function Steps({ at }: { at: 1 | 2 | 3 }) {
  const { t } = useLang();
  return (
    <ol className="rp-steps" aria-label={t(`الخطوة ${at} من 3`, `Step ${at} of 3`)}>
      {[t('صوّر', 'Photograph'), t('لوّن مكان الكسر', 'Paint'), t('أرسل', 'Send')].map((name, i) => <li key={name} aria-current={i + 1 === at ? 'step' : undefined}><b className={i + 1 > at ? 'carved' : undefined}>{i + 1}</b> <span>{name}</span></li>)}
    </ol>
  );
}

/** One screen of the way: its words, its picture, and what to press. On a phone the picture stands between them. */
export function Screen({ at, title, head, children, stage, foot, wide }: { at?: 1 | 2 | 3; title: ReactNode; head: RefObject<HTMLHeadingElement | null>; children?: ReactNode; stage?: ReactNode; foot: ReactNode; wide?: boolean }) {
  return (
    <section className="rp-screen" data-wide={wide || undefined}>
      <header className="rp-head">{at && <Steps at={at} />}<h1 ref={head} tabIndex={-1}>{title}</h1>{children}</header>
      {stage && <div className="rp-stage">{stage}</div>}
      <div className="rp-foot">{foot}</div>
    </section>
  );
}

const MOST = 500;
/** What goes to the store, with a few words. Without a painted place the words are needed: they are all the store has. */
export function SendForm({ needed, start = '', onType, onSend }: { needed: boolean; start?: string; onType?: (note: string) => void; onSend: (note: string) => Promise<unknown> }) {
  const { t } = useLang();
  const [note, setNote] = useState(start), [busy, setBusy] = useState(false), [error, setError] = useState<'empty' | 'failed' | null>(null);
  const send = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (needed && !note.trim()) { setError('empty'); event.currentTarget.querySelector('textarea')?.focus(); return; }
    setBusy(true); setError(null);
    onSend(note.trim()).catch((problem: unknown) => { console.error('SendForm: not sent', problem); setError('failed'); setBusy(false); });
  };
  return (
    <form className="rp-send" onSubmit={send} noValidate>
      {needed && <p>{t('يقرأ فريق المتجر وصفك ويرى صورتك، ثم يرد عليك بالسعر. لا نحضّر هنا صورة بعد الترميم، فهي تحتاج إلى تلوين مكان الكسر.', 'The store reads your description and looks at your photo, then answers with the price. We do not prepare a picture of the repaired box here: for that, the broken place has to be painted.')}</p>}
      <Words label={needed ? t('أين الكسر؟', 'Where is it broken?') : t('ملاحظة إلى المتجر', 'A note to the store')} optional={!needed} most={MOST} rows={3} value={note} hint={needed ? t('مثلاً: سقطت قطعتان من زاوية الغطاء، بجانب القفل.', 'For example: two pieces fell off the corner of the lid, next to the lock.') : undefined}
        error={error === 'empty' ? t('اكتب أين الكسر، ولو بكلمتين.', 'Write where it is broken, even in two words.') : undefined} onChange={(event) => { setNote(event.target.value); onType?.(event.target.value); if (error === 'empty') setError(null); }} />
      {!needed && <p className="rp-price">{t('سيرد عليك المتجر بالسعر، ولا تدفع شيئاً الآن.', 'The store answers with the price, and you pay nothing now.')}</p>}
      <button className="solid" aria-disabled={busy || undefined}>{busy ? t('جارٍ الإرسال…', 'Sending…') : t('أرسل الطلب إلى المتجر', 'Send the request to the store')}</button>
      {error === 'failed' && <p className="field-error" role="alert">{t('لم يصل الطلب. تحقّق من الإنترنت ثم أرسله مرة ثانية، فكل شيء ما زال هنا.', 'The request did not arrive. Check your connection and send it again: everything is still here.')}</p>}
    </form>
  );
}

/** It has arrived: what happens now, in order. */
export function Sent({ request, src, place, ratio, head }: { request: number; src: string; place?: string; ratio?: number; head: RefObject<HTMLHeadingElement | null> }) {
  const { t } = useLang();
  return (
    <Screen head={head} title={t('وصل طلبك إلى المتجر', 'The store has your request')} stage={<Broken src={src} place={place} ratio={ratio} alt={t('صورة صندوقك', 'The photo of your box')} eager />}
      foot={<>
        <ol className="rp-next">{[t('يرى المتجر صورتك ومكان الكسر.', 'The store looks at your photo and the broken place.'), t('يرسل لك السعر عبر رسائل الموقع أو على رقم هاتفك.', 'It sends you the price in the messages of this site or on your phone number.'), t('لا يبدأ العمل قبل أن توافق على السعر.', 'No work starts before you agree to the price.')].map((line, i) => <li key={line}><b className={i ? 'carved' : undefined}>{i + 1}</b><span>{line}</span></li>)}</ol>
        <p className="rp-do"><Link className="solid" to={`/orders?request=${request}`}>{t('تابع طلبك', 'Follow your request')}</Link><Link className="outline" to="/repair">{t('صوّر صندوقاً آخر', 'Photograph another box')}</Link></p>
      </>}>
      <p>{t('رقم الطلب', 'Request number')} <bdi dir="ltr">#{request}</bdi></p>
    </Screen>
  );
}

/** Asks first: a photo that is deleted does not come back. */
export function Remove({ of, onGone, children }: { of: { id: number; request_id: number | null }; onGone?: () => void; children: ReactNode }) {
  const { t } = useLang();
  const [asks, setAsks] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const yes = () => {
    setBusy(true); setError(null);
    repairs.remove(of.id).then(() => { onGone?.(); void reload('my'); }, (problem: unknown) => { console.error('Remove: not deleted', problem); setBusy(false); setError(t('لم تُحذف الصورة. أعد المحاولة.', 'The picture was not deleted. Try again.')); });
  };
  return (
    <>
      <button type="button" className="link" onClick={() => setAsks(true)}>{children}</button>
      {asks && <Ask title={t('تحذف هذه الصورة؟', 'Delete this picture?')} yes={t('احذف الصورة', 'Delete the picture')} busyText={t('جارٍ الحذف…', 'Deleting…')} onYes={yes} onClose={() => setAsks(false)} busy={busy} error={error}><p>{of.request_id ? t('تُحذف من حسابك ولا تعود. الطلب الذي أرسلته يبقى عند المتجر كما هو.', 'It leaves your account and does not come back. The request that you sent stays with the store as it is.') : t('تُحذف الصورة ونتيجتها، ولا تعود.', 'The photo and its result are deleted, and do not come back.')}</p></Ask>}
    </>
  );
}
