import { countWords } from '../../../shared/countWords.mjs';
import { timeText } from '../../../shared/staffDateTime.mjs';
import { useUnsavedChanges } from '../../../shared/unsavedChanges.js';
import { toLatinNum } from '../utils/formatters.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Clock, Pencil, Plus, QrCode, RefreshCw, Smartphone, Unlink, X } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { generateQrCodeImage, PAIRING_PIXELS_PER_MODULE } from '../utils/qrCodeImage.js';
import styles from './PhonePairingControls.module.css';
import { usePairingTheme } from './usePairingTheme.js';

const MAX_PHONES = 5;

function ConnectedDot() {
  return <span className={styles.dot} data-state="ready" aria-hidden="true" />;
}

function timestamp(value) {
  return value ? Date.parse(`${value.replace(' ', 'T')}Z`) : NaN;
}

/** R-PH `formatLastScanRelative`: «الآن», «منذ N ثانية/دقيقة», then the clock time; digits 0–9. */
function lastScan(value, now, english) {
  const at = timestamp(value);
  if (Number.isNaN(at)) return english ? 'No scans yet' : 'لم يمسح بعد';
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  if (seconds < 10) return english ? 'Just now' : 'الآن';
  if (seconds < 60) return english ? `${seconds}s ago` : `منذ ${countWords('second', seconds, 'ar', { afterPreposition: true })}`;
  if (seconds < 3600) return english ? `${Math.floor(seconds / 60)}m ago` : `منذ ${countWords('minute', Math.floor(seconds / 60), 'ar', { afterPreposition: true })}`;
  return timeText(at, english);
}

/** @param {() => (Element|true)} finalFocus — where the keyboard goes when the last of these windows closes */
export default function PhonePairingControls({ request, english, storeName, theme, finalFocus }) {
  usePairingTheme(theme);
  const { showToast } = useToast();
  const [devices, setDevices] = useState([]);
  const [posReady, setPosReady] = useState(false);
  const [modal, setModal] = useState(null);
  // One window can lead to the other. Only the last one gives the keyboard back.
  const next = useRef(null);
  const show = useCallback((name) => { next.current = name; setModal(name); }, []);
  const giveBack = () => next.current === null ? finalFocus() : false;
  const [pairing, setPairing] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState(null);
  const [label, setLabel] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState('');
  const renamed = editing !== null && label !== devices.find((device) => device.id === editing)?.label;
  const { requestClose } = useUnsavedChanges(renamed, () => {
    setConfirm(false);
    setEditing(null);
    show(null);
  });
  const refresh = useCallback(() => request('posPhones').then((data) => { setDevices(data.devices); setPosReady(data.pos_ready); setNow(Date.now()); return data.devices; }).catch((failure) => {
    setPosReady(false);
    setNow(Date.now());
    throw failure;
  }), [request]);

  useEffect(() => {
    if (!modal) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [modal]);
  useEffect(() => {
    if (modal !== 'pair' || !pairing?.id || pairing.status === 'consumed') return undefined;
    const timer = window.setInterval(() => {
      request('posPairingStatus', pairing.id).then((data) => {
        if (data.status === 'consumed') { setPairing((current) => current?.id === pairing.id ? { ...current, status: 'consumed' } : current); refresh().catch(() => {}); }
      }).catch(() => {});
    }, 2000);
    return () => window.clearInterval(timer);
  }, [modal, pairing?.id, pairing?.status, refresh, request]);

  const pair = useCallback(async () => {
    show('pair');
    setPairing(null);
    setError('');
    try {
      const data = await request('posPairingCode');
      const base = import.meta.env.BASE_URL.replace(/\/$/, '');
      const url = `${window.location.origin}${base}/phone-scanner#${data.code}`;
      const image = await generateQrCodeImage(url, { pixelsPerModule: PAIRING_PIXELS_PER_MODULE });
      setPairing({ id: data.id, status: 'pending', image: image.dataUrl, expires: Date.now() + data.expires_in * 1000 });
      setNow(Date.now());
    } catch (failure) {
      console.error('PhonePairingControls.pair: failed', { status: failure?.status });
      setError(english ? 'Could not create a pairing code.' : 'تعذّر إنشاء رمز الربط.');
    }
  }, [request, english, show]);

  useEffect(() => {
    let active = true;
    refresh().then((phones) => {
      if (!active || window.location.hash !== '#pair-phone') return;
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      // An external URL must not silently invalidate a manager's current pairing code.
      const source = document.referrer && new URL(document.referrer);
      if (!source || source.origin !== window.location.origin || source.pathname !== import.meta.env.BASE_URL + 'phone-scanner') return;
      if (phones.length >= MAX_PHONES) show('manage');
      else void pair();
    }).catch(() => {});
    const timer = window.setInterval(() => refresh().catch(() => {}), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [pair, refresh, show]);

  async function mutate(action, report = setError) {
    try {
      await action();
      try {
        await refresh();
      } finally {
        setConfirm(false);
        setEditing(null);
      }
    } catch (failure) {
      console.error('PhonePairingControls.mutate: failed', { status: failure?.status });
      report(english ? 'Could not update paired phones.' : 'تعذّر تحديث الهواتف المربوطة.');
    }
  }

  const seconds = Math.max(0, Math.ceil(((pairing?.expires || now) - now) / 1000));
  const expired = Boolean(pairing) && !seconds;
  const atLimit = devices.length >= MAX_PHONES;
  const full = atLimit && pairing?.status !== 'consumed'; // the window says so and leads to the paired phones itself
  const connected = devices.filter((device) => device.last_seen_at && now - timestamp(device.last_seen_at) < 15000).length;
  const dir = english ? 'ltr' : 'rtl';
  const close = english ? 'Close' : 'إغلاق';
  const clock = <bdi dir="ltr">{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</bdi>;
  const places = <bdi dir="ltr">{devices.length}/{MAX_PHONES}</bdi>;

  return (
    <>
      <Button variant="outline" icon={connected ? ConnectedDot : Smartphone} onClick={() => devices.length ? show('manage') : pair()}>
        {devices.length ? countWords('connectedPhone', connected, english ? 'en' : 'ar') : (english ? 'Pair phone scanner' : 'ربط الهاتف كقارئ')}
      </Button>

      <Modal isOpen={modal === 'pair'} onClose={() => show(null)} finalFocus={giveBack} title={english ? 'Pair a phone as a scanner' : 'ربط هاتف كقارئ'} size="md" theme={theme} dir={dir} closeLabel={close}
        footer={<div className={styles.foot}>
          {devices.length && !full ? <Button variant="outline" icon={Smartphone} onClick={() => show('manage')}><span>{english ? <>Paired phones ({places})</> : <>الهواتف المربوطة ({places})</>}</span></Button> : null}
          <Button variant="ghost" onClick={() => show(null)}>{close}</Button>
        </div>}>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        {pairing?.status === 'consumed' ? (
          <div className={styles.message} role="status">
            <CheckCircle2 className={styles.good} size={36} strokeWidth={1.5} aria-hidden="true" />
            <strong>{english ? 'The phone is paired' : 'تم ربط الهاتف'}</strong>
            <p>{english ? <>It scans products into the invoice of <bdi>{storeName}</bdi> for 7 days.</> : <>صار يمسح المنتجات إلى فاتورة <bdi>{storeName}</bdi> لمدة 7 أيام.</>}</p>
            {atLimit ? null : <Button variant="outline" icon={Plus} onClick={pair}>{english ? 'Pair another phone' : 'ربط هاتف آخر'}</Button>}
          </div>
        ) : full ? (
          <div className={styles.message} role="alert">
            <strong>{english ? `${MAX_PHONES} phones are paired, the most a branch can have` : `الفرع مربوط بـ${MAX_PHONES} هواتف، وهذا أقصى عدد`}</strong>
            <p>{english ? 'Disconnect one of them to pair another.' : 'افصل واحداً منها لتربط غيره.'}</p>
            <Button icon={Smartphone} onClick={() => show('manage')}>{english ? 'Open the paired phones' : 'فتح الهواتف المربوطة'}</Button>
          </div>
        ) : (
          <div className={styles.pair}>
            <ol className={styles.steps}>
              <li>{english ? 'Open the camera on the phone.' : 'افتح الكاميرا على الهاتف.'}</li>
              <li>{english ? 'Point it at this code and press the link that appears.' : 'وجّهها إلى هذا الرمز، واضغط الرابط الذي يظهر.'}</li>
              <li>{english ? 'Scan the products: they go into the invoice on this screen.' : 'امسح المنتجات بالهاتف، فتدخل إلى الفاتورة على هذه الشاشة.'}</li>
            </ol>
            <div className={styles.stage}>
              <div className={styles.code} data-expired={expired}>
                {pairing?.image ? <img src={pairing.image} width="208" height="208" alt={english ? 'Phone pairing code' : 'رمز ربط الهاتف'} /> : null}
                {expired ? <div className={styles.over}><Clock size={22} aria-hidden="true" /><strong>{english ? 'The code has expired' : 'انتهت مدة الرمز'}</strong></div> : null}
              </div>
              {expired
                ? <Button icon={RefreshCw} onClick={pair}>{english ? 'New code' : 'رمز جديد'}</Button>
                : <p className={styles.time} data-soon={seconds > 0 && seconds <= 20}><span>{english ? 'Works for' : 'يعمل لمدة'} <strong>{clock}</strong></span><button type="button" className={styles.again} onClick={pair}>{english ? 'New code' : 'رمز جديد'}</button></p>}
            </div>
            <p className={styles.about}>{english
              ? 'The phone stays paired for 7 days without signing in. It scans products and enters a coupon, and does nothing else. If it is lost, disconnect it from the phone button at the top of the page.'
              : 'يبقى الهاتف مربوطاً 7 أيام دون تسجيل دخول. يمسح المنتجات ويُدخل الكوبون، ولا يفعل غير ذلك. إن ضاع، فافصله من زر الهاتف أعلى الصفحة.'}</p>
          </div>
        )}
      </Modal>

      <Modal isOpen={modal === 'manage'} suspended={confirm} onClose={requestClose} finalFocus={giveBack} title={english ? 'Paired phones' : 'الهواتف المربوطة'} subtitle={english ? <>{devices.length} of {MAX_PHONES} · <bdi>{storeName}</bdi></> : <>{devices.length} من {MAX_PHONES} · <bdi>{storeName}</bdi></>} size="lg" theme={theme} dir={dir} closeLabel={close}
        footer={<div className={styles.foot}>
          {devices.length ? <Button variant="ghost" className={styles.unlink} icon={Unlink} onClick={() => { setError(''); setConfirm(true); }}>{english ? 'Disconnect all' : 'فصل الكل'}</Button> : null}
          <Button variant="ghost" onClick={() => show(null)}>{close}</Button>
          {devices.length ? <Button icon={Plus} onClick={pair} disabled={atLimit}>{atLimit ? <span>{english ? <>No room for more ({places})</> : <>اكتمل العدد ({places})</>}</span> : (english ? 'Pair another phone' : 'ربط هاتف آخر')}</Button> : null}
        </div>}>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        {devices.length ? <>
          <ul className={styles.phones}>{devices.map((device) => {
            const online = Boolean(device.last_seen_at && now - timestamp(device.last_seen_at) < 15000);
            const status = !online ? (english ? 'Offline' : 'غير متصل') : posReady ? (english ? 'Ready to scan' : 'جاهز للمسح') : (english ? 'Connected, waits for the sale screen' : 'متصل، ينتظر شاشة البيع');
            const days = Math.max(0, Math.ceil((timestamp(device.expires_at) - now) / 86400000));
            return (
              <li key={device.id}>
                <div className={styles.phone}>
                  {editing === device.id ? (
                    <form className={styles.rename} data-edited={renamed} onSubmit={(event) => { event.preventDefault(); mutate(() => request('posRenamePhone', device.id, { label })); }}>
                      <input className={styles.field} dir="auto" placeholder=" " aria-label={english ? 'Short phone label' : 'تسمية قصيرة للهاتف'} maxLength={80} value={label} autoFocus onChange={(event) => setLabel(event.target.value)} />
                      <button type="submit" className={styles.icon} aria-label={english ? 'Save label' : 'حفظ التسمية'}><Check size={17} aria-hidden="true" /></button>
                      <button type="button" className={styles.icon} aria-label={english ? 'Cancel rename' : 'إلغاء التعديل'} onClick={() => setEditing(null)}><X size={17} aria-hidden="true" /></button>
                    </form>
                  ) : (
                    <div className={styles.name}>
                      <strong><bdi>{device.label}</bdi></strong>
                      <button type="button" className={styles.icon} aria-label={english ? `Rename ${device.label}` : `تعديل تسمية ${device.label}`} title={english ? 'Rename' : 'تعديل التسمية'} onClick={() => { setEditing(device.id); setLabel(device.label); }}><Pencil size={15} aria-hidden="true" /></button>
                    </div>
                  )}
                  <p><span className={styles.dot} data-state={!online ? 'off' : posReady ? 'ready' : 'waiting'} aria-hidden="true" /><b>{status}</b>{device.device_name ? <> · <bdi>{toLatinNum(device.device_name)}</bdi></> : null}</p>
                  <p>{english ? 'Last scan: ' : 'آخر مسح: '}<span>{lastScan(device.last_scanned_at, now, english)}</span> · {english ? `Scans: ${device.scan_count}` : `المسوحات: ${device.scan_count}`} · {english ? `${countWords('day', days, 'en')} left` : `المتبقي: ${countWords('day', days)}`}</p>
                </div>
                <Button size="sm" variant="ghost" className={styles.unlink} icon={Unlink} aria-label={english ? `Disconnect ${device.label}` : `فصل ${device.label}`} onClick={() => mutate(() => request('posRevokePhone', device.id))}>{english ? 'Disconnect' : 'فصل'}</Button>
              </li>
            );
          })}</ul>
          <p className={styles.about}>{english
            ? 'A phone only scans products and enters a coupon. Signing out does not disconnect it. A changed password does.'
            : 'الهاتف يمسح المنتجات ويُدخل الكوبون فقط. لا يفصله تسجيل الخروج، ويفصله تغيير كلمة المرور.'}</p>
        </> : (
          <div className={styles.message}>
            <Smartphone size={32} strokeWidth={1.5} aria-hidden="true" />
            <strong>{english ? 'No phone is paired yet' : 'لا يوجد هاتف مربوط بعد'}</strong>
            <p>{english ? `A phone scans products into the invoice from anywhere in the shop. Up to ${MAX_PHONES} phones.` : `يمسح الهاتف المنتجات إلى الفاتورة من أي مكان في المتجر. حتى ${MAX_PHONES} هواتف.`}</p>
            <Button icon={QrCode} onClick={pair}>{english ? 'Pair a phone' : 'ربط هاتف'}</Button>
          </div>
        )}
      </Modal>
      {confirm && (
        <ConfirmModal
          isOpen
          focusCancel
          theme={theme}
          title={english ? 'Disconnect all' : 'فصل الكل'}
          message={english
            ? `Disconnect all ${devices.length} phones now? None of them can scan until you pair it again.`
            : `هل تفصل كل الهواتف المربوطة (${devices.length}) الآن؟ لن يمسح أي منها قبل أن تربطه من جديد.`}
          confirmLabel={english ? 'Disconnect all phones' : 'فصل كل الهواتف'}
          cancelLabel={english ? 'Cancel' : 'إلغاء'}
          loading={disconnecting}
          onClose={() => setConfirm(false)}
          onConfirm={async () => {
            setDisconnecting(true);
            // ADR 0034: a failed disconnect-all reports through the app's Toast, not inside the confirm.
            await mutate(() => request('posRevokePhones'), (message) => showToast({ message, type: 'error' }));
            setDisconnecting(false);
          }}
        />
      )}
    </>
  );
}
