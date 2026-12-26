import { countWords } from '../../../shared/countWords.mjs';
import { timeText } from '../../../shared/staffDateTime.mjs';
import { useUnsavedChanges } from '../../../shared/unsavedChanges.js';
import { toLatinNum } from '../utils/formatters.js';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Clock, Pencil, Plus, QrCode, RefreshCw, ShieldCheck, Smartphone, Unlink, X } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { generateQrCodeImage, PAIRING_PIXELS_PER_MODULE } from '../utils/qrCodeImage.js';
import styles from './PhonePairing.module.css';
import { usePairingTheme } from './usePairingTheme.js';

const MAX_PHONES = 5;

function ConnectedDot() {
  return <span className={styles.connectedPulseDot} aria-hidden="true" />;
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

export default function PhonePairingControls({ request, english, storeName, theme }) {
  usePairingTheme(theme);
  const { showToast } = useToast();
  const [devices, setDevices] = useState([]);
  const [posReady, setPosReady] = useState(false);
  const [modal, setModal] = useState(null);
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
    setModal(null);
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
    setModal('pair');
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
      setError(english ? 'Could not create a pairing code.' : 'تعذّر إنشاء رمز الاقتران.');
    }
  }, [request, english]);

  useEffect(() => {
    let active = true;
    refresh().then((phones) => {
      if (!active || window.location.hash !== '#pair-phone') return;
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      // An external URL must not silently invalidate a manager's current pairing code.
      const source = document.referrer && new URL(document.referrer);
      if (!source || source.origin !== window.location.origin || source.pathname !== import.meta.env.BASE_URL + 'phone-scanner') return;
      if (phones.length >= MAX_PHONES) setModal('manage');
      else void pair();
    }).catch(() => {});
    const timer = window.setInterval(() => refresh().catch(() => {}), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [pair, refresh]);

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
      report(english ? 'Could not update paired phones.' : 'تعذّر تحديث الهواتف المقترنة.');
    }
  }

  const seconds = Math.max(0, Math.ceil(((pairing?.expires || now) - now) / 1000));
  const urgent = Boolean(pairing) && seconds > 0 && seconds <= 20;
  const atLimit = devices.length >= MAX_PHONES;
  const connected = devices.filter((device) => device.last_seen_at && now - timestamp(device.last_seen_at) < 15000).length;
  return (
    <>
      <Button variant="outline" className={connected ? styles.connectedBadgeBtn : undefined} icon={connected ? ConnectedDot : Smartphone} onClick={() => devices.length ? setModal('manage') : pair()}>
        {devices.length ? countWords('connectedPhone', connected, english ? 'en' : 'ar') : (english ? 'Pair phone scanner' : 'ربط الهاتف كقارئ')}
      </Button>
      <Modal isOpen={modal === 'pair'} onClose={() => setModal(null)} title={english ? 'Pair Employee Phone as QR Scanner' : 'ربط هاتف موظف كقارئ QR'} size="md" theme={theme} dir={english ? 'ltr' : 'rtl'} variant="phone-pairing" closeLabel={english ? 'Close' : 'إغلاق'}
        footer={<div className={styles.modalFooterSpread}>{devices.length ? <Button variant="outline" size="sm" icon={Smartphone} onClick={() => setModal('manage')}>{english ? `Manage Paired (${devices.length}/${MAX_PHONES})` : <>إدارة الهواتف (<bdi dir="ltr">{devices.length}/{MAX_PHONES}</bdi>)</>}</Button> : <span className={styles.footerCapacityHint}>{english ? `Capacity: 0 / ${MAX_PHONES} phones` : <>السعة المتاحة: <bdi dir="ltr">0 / {MAX_PHONES}</bdi> هواتف</>}</span>}<Button variant="outline" size="sm" onClick={() => setModal(null)}>{english ? 'Close' : 'إغلاق'}</Button></div>}>
        <div className={styles.pairingModalBody} dir={english ? 'ltr' : 'rtl'}>
          {error ? <p role="alert">{error}</p> : null}
          {pairing?.status === 'consumed' ? <div className={styles.pairedSuccessBox} role="status"><div className={styles.pairedSuccessHeader}><CheckCircle2 size={24} aria-hidden="true" /><div><strong>{english ? 'Phone paired for scans and coupon codes' : 'تم اقتران الهاتف لمسح المنتجات وإدخال رموز الكوبونات'}</strong><p>{english ? <>The phone is now linked to <bdi>{storeName}</bdi> for 7 days. The single-use QR token has been invalidated.</> : <>أصبح الهاتف مرتبطاً بفرع <bdi>{storeName}</bdi> لمدة 7 أيام، وأُبطل رمز الاقتران أحادي الاستخدام.</>}</p></div></div>
            {devices.length < MAX_PHONES ? (
              <div className={styles.pairedSuccessActions}>
                <Button variant="outline" icon={Plus} onClick={pair}>{english ? 'Pair Another Phone' : 'ربط هاتف آخر'}</Button>
              </div>
            ) : null}
          </div> : devices.length >= MAX_PHONES ? <div className={styles.limitReachedBox} role="alert"><AlertTriangle size={22} aria-hidden="true" /><div><strong>{english ? `Maximum of ${MAX_PHONES} paired phones reached` : `بلغ الفرع الحد الأقصى (${MAX_PHONES} هواتف مقترنة)`}</strong><p>{english ? 'Disconnect one existing phone before generating a new pairing QR code.' : <>افصل أحد الهواتف المقترنة حالياً لتتمكن من توليد رمز اقتران جديد لفرع <bdi>{storeName}</bdi>.</>}</p><Button size="sm" icon={Smartphone} onClick={() => setModal('manage')}>{english ? 'Open Paired Phones' : 'فتح قائمة الهواتف المقترنة'}</Button></div></div> : (
            <div className={styles.qrStageCard}>
              <div className={`${styles.qrFrameWrap} ${!seconds ? styles.qrFrameExpired : ''}`}>
                {pairing?.image ? <img src={pairing.image} width="176" height="176" alt={english ? 'Single-use phone pairing QR code' : 'رمز QR مؤقت أحادي الاستخدام للاقتران'} /> : null}
                {pairing && !seconds ? <div className={styles.qrExpiredOverlay}><Clock size={22} /><strong>{english ? 'Code expired' : 'انتهت الصلاحية'}</strong></div> : null}
              </div>
              <div className={styles.qrStageMeta}>
                <div className={styles.tokenRow}><span className={styles.tokenCode}>{english ? 'Single-use code' : 'رمز أحادي الاستخدام'}</span><span className={styles.scopePill}><bdi dir="ltr">pos:scan</bdi></span></div>
                <div className={styles.countdownBlock}><div className={styles.countdownHeader}><span className={styles.countdownLabel}><Clock size={14} aria-hidden="true" />{pairing && !seconds ? (english ? 'Single-use code expired' : 'انتهت مهلة رمز الاقتران') : (english ? 'Single-use code valid for' : 'رمز أحادي الاستخدام صالح لمدة')}</span><strong className={`${styles.countdownClock} ${urgent ? styles.countdownUrgent : ''}`}><bdi dir="ltr">{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</bdi></strong></div><div className={styles.progressTrack} aria-hidden="true"><div className={`${styles.progressFill} ${urgent ? styles.progressUrgent : ''}`} style={{ width: `${seconds / 120 * 100}%` }} /></div></div>
                <div className={styles.qrStageActions}>{pairing && !seconds ? <Button size="sm" icon={RefreshCw} onClick={pair}>{english ? 'Generate New Code (120s)' : 'إعادة توليد رمز جديد (120 ثانية)'}</Button> : <Button size="sm" variant="outline" icon={RefreshCw} onClick={pair}>{english ? 'Regenerate QR' : 'إعادة توليد الرمز'}</Button>}</div>
              </div>
            </div>
          )}
          {pairing?.status !== 'consumed' && !atLimit ? <div className={styles.securityNoteGrid}><div className={styles.securityNoteItem}><ShieldCheck size={16} /><span>{english ? 'Scan products and enter coupon codes for this branch without manager login.' : <>صلاحية مسح المنتجات وإدخال رموز الكوبونات لفرع <bdi>{storeName}</bdi> دون تسجيل دخول المدير على الهاتف.</>}</span></div><div className={styles.securityNoteItem}><Clock size={16} /><span>{english ? 'Pairing lasts 7 days, for up to 5 phones.' : 'يمتد الاقتران لمدة 7 أيام، حتى 5 هواتف.'}</span></div></div> : null}
        </div>
      </Modal>
      <Modal isOpen={modal === 'manage'} suspended={confirm} onClose={requestClose} title={english ? 'Paired Employee Phones' : 'الهواتف المقترنة كقارئ QR'} size="lg" theme={theme} dir={english ? 'ltr' : 'rtl'} variant="phone-pairing" closeLabel={english ? 'Close' : 'إغلاق'}
        footer={<div className={styles.modalFooterSpread}><div className={styles.footerActionCluster}><Button size="sm" icon={Plus} onClick={pair} disabled={atLimit}>{atLimit ? (english ? `Limit Reached (${MAX_PHONES}/${MAX_PHONES})` : <>بلغ الحد (<bdi dir="ltr">{MAX_PHONES}/{MAX_PHONES}</bdi>)</>) : (english ? 'Pair Another Phone' : 'ربط هاتف آخر')}</Button>{devices.length ? <Button size="sm" variant="outline" icon={Unlink} className={styles.disconnectBtn} onClick={() => { setError(''); setConfirm(true); }}>{english ? 'Disconnect All' : 'فصل الكل'}</Button> : null}</div><Button size="sm" variant="outline" onClick={() => setModal(null)}>{english ? 'Close' : 'إغلاق'}</Button></div>}>
        <div className={styles.manageModalBody} dir={english ? 'ltr' : 'rtl'}>
          <div className={styles.manageSummaryStrip}><div className={styles.manageSummaryText}><strong>{english ? <>{devices.length} of {MAX_PHONES} personal phones paired for <bdi>{storeName}</bdi></> : <>{devices.length} من أصل {MAX_PHONES} هواتف شخصية مقترنة بفرع <bdi>{storeName}</bdi></>}</strong><span>{english ? 'Product scans and coupon codes only, valid for 7 days. Stays active across daily logout and revokes on disconnect or password change.' : 'مسح المنتجات وإدخال رموز الكوبونات فقط لمدة 7 أيام. يبقى الربط محفوظاً عند تسجيل الخروج اليومي ويُلغى بالفصل اليدوي أو تغيير كلمة المرور.'}</span></div><span className={styles.capacityBadge}><bdi dir="ltr">{devices.length} / {MAX_PHONES}</bdi></span></div>
          {error ? <p role="alert">{error}</p> : null}
          {devices.length ? <ul className={styles.phoneList}>{devices.map((device) => {
            const online = Boolean(device.last_seen_at && now - timestamp(device.last_seen_at) < 15000);
            const status = !online ? (english ? 'Offline' : 'غير متصل') : posReady ? (english ? 'Connected · Ready' : 'متصل · جاهز للمسح') : (english ? 'Connected · Waiting for POS' : 'متصل · بانتظار شاشة البيع');
            const days = Math.max(0, Math.ceil((timestamp(device.expires_at) - now) / 86400000));
            return <li className={styles.phoneRow} key={device.id}><div className={styles.phoneRowMain}><div className={styles.phoneIconWrap} aria-hidden="true"><Smartphone size={18} /><span className={`${styles.phoneStatusDot} ${online ? (posReady ? styles.dotLive : styles.dotPaused) : styles.dotOffline}`} /></div><div className={styles.phoneIdentity}>{editing === device.id
              ? <form className={styles.inlineRenameForm} data-edited={renamed} onSubmit={(event) => { event.preventDefault(); mutate(() => request('posRenamePhone', device.id, { label })); }}><input dir="auto" placeholder=" " aria-label={english ? 'Short phone label' : 'تسمية قصيرة للهاتف'} maxLength={80} value={label} autoFocus onChange={(event) => setLabel(event.target.value)} /><button type="submit" className={styles.iconActionBtnPrimary} aria-label={english ? 'Save label' : 'حفظ التسمية'}><Check size={14} aria-hidden="true" /></button><button type="button" className={styles.iconActionBtn} aria-label={english ? 'Cancel rename' : 'إلغاء التعديل'} onClick={() => setEditing(null)}><X size={14} aria-hidden="true" /></button></form>
              : <div className={styles.phoneTitleRow}><strong><bdi>{device.label}</bdi></strong><button type="button" className={styles.renameTriggerBtn} aria-label={english ? `Rename ${device.label}` : `تعديل تسمية ${device.label}`} title={english ? 'Edit short name' : 'تعديل التسمية القصيرة'} onClick={() => { setEditing(device.id); setLabel(device.label); }}><Pencil size={13} aria-hidden="true" /><span>{english ? 'Rename' : 'تسمية'}</span></button></div>}
              <div className={styles.phoneAutoMeta}>
                {device.device_name ? <><span><bdi>{toLatinNum(device.device_name)}</bdi></span><span aria-hidden="true">·</span></> : null}
                <span>{status}</span>
              </div>
              <div className={styles.phoneStatsRow}><span>{english ? 'Last scan: ' : 'آخر مسح: '}<b>{lastScan(device.last_scanned_at, now, english)}</b></span><span aria-hidden="true">·</span><span>{english ? `Scans: ${device.scan_count}` : `المسوحات: ${device.scan_count}`}</span><span aria-hidden="true">·</span><span>{english ? `${countWords('day', days, 'en')} left` : `المتبقي: ${countWords('day', days)}`}</span></div></div></div>
              <div className={styles.phoneRowActions}><Button size="sm" variant="outline" className={styles.disconnectBtn} icon={Unlink} onClick={() => mutate(() => request('posRevokePhone', device.id))}>{english ? 'Disconnect' : 'فصل'}</Button></div></li>;
          })}</ul> : <div className={styles.emptyPhonesState}><Smartphone size={26} aria-hidden="true" /><strong>{english ? 'No employee phones paired yet' : 'لا توجد هواتف مقترنة حالياً'}</strong><p>{english ? 'Generate a 120-second single-use QR code to pair up to 5 employee phones for 7 days.' : 'ولّد رمز QR مؤقتاً لمدة 120 ثانية لربط حتى 5 هواتف للموظفين لمدة 7 أيام بدون تسجيل دخول المدير.'}</p><Button size="sm" icon={QrCode} onClick={pair}>{english ? 'Pair Phone Scanner' : 'ربط الهاتف كقارئ'}</Button></div>}
        </div>
      </Modal>
      {confirm && (
        <ConfirmModal
          isOpen
          focusCancel
          theme={theme}
          title={english ? 'Disconnect All' : 'فصل الكل'}
          message={english
            ? `Disconnect all ${devices.length} paired phones immediately? Their pos:scan tokens will be revoked.`
            : `فصل جميع الهواتف المقترنة (${devices.length}) فوراً وإلغاء رموز المسح الخاصة بها؟`}
          confirmLabel={english ? 'Confirm Disconnect All' : 'تأكيد فصل الكل'}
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
