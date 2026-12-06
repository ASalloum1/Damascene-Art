import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Pencil, QrCode, RefreshCw, ShieldCheck, Smartphone, Trash2, Unlink } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { generateQrCodeImage, PAIRING_PIXELS_PER_MODULE } from '../utils/qrCodeImage.js';
import styles from './PhonePairing.module.css';
import { usePairingTheme } from './usePairingTheme.js';

function timestamp(value) {
  return value ? Date.parse(`${value.replace(' ', 'T')}Z`) : NaN;
}

export default function PhonePairingControls({ request, english, storeName, theme }) {
  usePairingTheme(theme);
  const [devices, setDevices] = useState([]);
  const [posReady, setPosReady] = useState(false);
  const [modal, setModal] = useState(null);
  const [pairing, setPairing] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState(null);
  const [label, setLabel] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');
  const refresh = useCallback(() => request('posPhones').then((data) => { setDevices(data.devices); setPosReady(data.pos_ready); setNow(Date.now()); }).catch((failure) => {
    setPosReady(false);
    setNow(Date.now());
    throw failure;
  }), [request]);

  useEffect(() => {
    refresh().catch(() => {});
    const timer = window.setInterval(() => refresh().catch(() => {}), 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);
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

  async function pair() {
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
  }

  async function mutate(action) {
    try {
      await action();
      setConfirm(null);
      setEditing(null);
      await refresh();
    } catch (failure) {
      console.error('PhonePairingControls.mutate: failed', { status: failure?.status });
      setError(english ? 'Could not update paired phones.' : 'تعذّر تحديث الهواتف المقترنة.');
    }
  }

  const seconds = Math.max(0, Math.ceil(((pairing?.expires || now) - now) / 1000));
  const connected = devices.filter((device) => device.last_seen_at && now - timestamp(device.last_seen_at) < 15000).length;
  return (
    <>
      <button type="button" className={connected ? styles.connectedBadgeBtn : styles.pairTriggerBtn} onClick={() => devices.length ? setModal('manage') : pair()}>
        {connected ? <span className={styles.connectedPulseDot} aria-hidden="true" /> : <Smartphone size={16} aria-hidden="true" />}
        {devices.length ? (english ? `${connected} ${connected === 1 ? 'phone' : 'phones'} connected` : `${connected} ${connected >= 3 && connected <= 10 ? 'هواتف متصلة' : 'هاتف متصل'}`) : (english ? 'Pair phone scanner' : 'ربط الهاتف كقارئ')}
      </button>
      <Modal isOpen={modal === 'pair'} onClose={() => setModal(null)} title={english ? 'Pair Employee Phone as QR Scanner' : 'ربط هاتف موظف كقارئ QR'} size="md" theme={theme} dir={english ? 'ltr' : 'rtl'} variant="phone-pairing" closeLabel={english ? 'Close' : 'إغلاق'}
        footer={<div className={styles.modalFooterSpread}><span className={styles.footerCapacityHint}>{english ? 'Capacity' : 'السعة المتاحة'}: {devices.length} / 5</span><Button variant="outline" size="sm" onClick={() => setModal(null)}>{english ? 'Close' : 'إغلاق'}</Button></div>}>
        <div className={styles.pairingModalBody} dir={english ? 'ltr' : 'rtl'}>
          {error ? <p role="alert">{error}</p> : null}
          {pairing?.status === 'consumed' ? <div className={styles.pairedSuccessBox} role="status"><div className={styles.pairedSuccessHeader}><CheckCircle2 size={24} /><div><strong>{english ? 'Phone paired with scan-only access' : 'تم اقتران الهاتف بنجاح بصلاحية مسح فقط'}</strong><p>{english ? 'The single-use code has been invalidated.' : 'أُبطل رمز الاقتران أحادي الاستخدام.'}</p></div></div>{devices.length < 5 ? <Button variant="outline" size="sm" onClick={pair}>{english ? 'Pair another phone' : 'ربط هاتف آخر'}</Button> : null}</div> : devices.length >= 5 ? <p role="alert">{english ? 'Maximum of 5 paired phones reached.' : 'بلغ الفرع الحد الأقصى، 5 هواتف مقترنة.'}</p> : (
            <div className={styles.qrStageCard}>
              <div className={`${styles.qrFrameWrap} ${!seconds ? styles.qrFrameExpired : ''}`}>
                {pairing?.image ? <img src={pairing.image} width="176" height="176" alt={english ? 'Single-use phone pairing QR code' : 'رمز QR مؤقت أحادي الاستخدام للاقتران'} /> : null}
                {pairing && !seconds ? <div className={styles.qrExpiredOverlay}><Clock size={22} /><strong>{english ? 'Code expired' : 'انتهت الصلاحية'}</strong></div> : null}
              </div>
              <div className={styles.qrStageMeta}>
                <div className={styles.tokenRow}><span className={styles.tokenCode}>{english ? 'Single-use code' : 'رمز أحادي الاستخدام'}</span><span className={styles.scopePill} dir="ltr">pos:scan</span></div>
                <div className={styles.countdownBlock}><div className={styles.countdownHeader}><span className={styles.countdownLabel}><Clock size={14} />{english ? 'Single-use code valid for' : 'رمز أحادي الاستخدام صالح لمدة'}</span><strong className={styles.countdownClock} dir="ltr">{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</strong></div><div className={styles.progressTrack}><div className={styles.progressFill} style={{ width: `${seconds / 120 * 100}%` }} /></div></div>
                <div className={styles.qrStageActions}><Button size="sm" variant="outline" icon={RefreshCw} onClick={pair}>{english ? 'Regenerate QR' : 'إعادة توليد الرمز'}</Button></div>
              </div>
            </div>
          )}
          <div className={styles.securityNoteGrid}><div className={styles.securityNoteItem}><ShieldCheck size={16} /><span>{english ? 'Scan-only access for this branch, without manager login on the phone.' : `صلاحية مسح فقط لفرع ${storeName} دون تسجيل دخول المدير على الهاتف.`}</span></div><div className={styles.securityNoteItem}><Clock size={16} /><span>{english ? 'Pairing lasts 7 days, for up to 5 phones.' : 'يمتد الاقتران لمدة 7 أيام، حتى 5 هواتف.'}</span></div></div>
        </div>
      </Modal>
      <Modal isOpen={modal === 'manage'} onClose={() => setModal(null)} title={english ? 'Manage paired phones' : 'إدارة الهواتف المقترنة'} size="lg" theme={theme} dir={english ? 'ltr' : 'rtl'} variant="phone-pairing" closeLabel={english ? 'Close' : 'إغلاق'}
        footer={<div className={styles.modalFooterSpread}><div className={styles.footerActionCluster}><Button size="sm" icon={QrCode} onClick={pair} disabled={devices.length >= 5}>{english ? 'Pair another phone' : 'ربط هاتف آخر'}</Button><Button size="sm" variant="outline" icon={Trash2} onClick={() => setConfirm('all')} disabled={!devices.length}>{english ? 'Disconnect all' : 'فصل الكل'}</Button></div><Button size="sm" variant="outline" onClick={() => setModal(null)}>{english ? 'Close' : 'إغلاق'}</Button></div>}>
        <div className={styles.manageModalBody} dir={english ? 'ltr' : 'rtl'}>
          <div className={styles.manageSummaryStrip}><div className={styles.manageSummaryText}><strong>{devices.length} / 5 {english ? `phones paired for ${storeName}` : `هواتف مقترنة بفرع ${storeName}`}</strong><span>{english ? 'Scan-only access for 7 days.' : 'صلاحية مسح فقط لمدة 7 أيام.'}</span></div><span className={styles.capacityBadge} dir="ltr">{devices.length} / 5</span></div>
          {error ? <p role="alert">{error}</p> : null}
          {confirm ? <div className={styles.confirmDangerBar} role="alert"><span>{english ? 'Disconnect selected phone(s)?' : 'فصل الهواتف المحددة؟'}</span><div className={styles.confirmDangerActions}><Button size="sm" variant="danger" onClick={() => mutate(() => confirm === 'all' ? request('posRevokePhones') : request('posRevokePhone', confirm))}>{english ? 'Confirm' : 'تأكيد'}</Button><Button size="sm" variant="outline" onClick={() => setConfirm(null)}>{english ? 'Cancel' : 'إلغاء'}</Button></div></div> : null}
          <ul className={styles.phoneList}>{devices.map((device) => {
            const online = Boolean(device.last_seen_at && now - timestamp(device.last_seen_at) < 15000);
            const status = !online ? (english ? 'Offline' : 'غير متصل') : posReady ? (english ? 'Connected · Ready' : 'متصل · جاهز للمسح') : (english ? 'Connected · Waiting for POS' : 'متصل · بانتظار شاشة البيع');
            return <li className={styles.phoneRow} key={device.id}><div className={styles.phoneRowMain}><div className={styles.phoneIconWrap}><Smartphone size={18} /><span className={`${styles.phoneStatusDot} ${online ? (posReady ? styles.dotLive : styles.dotPaused) : styles.dotOffline}`} aria-hidden="true" /></div><div className={styles.phoneIdentity}>{editing === device.id ? <form className={styles.inlineRenameForm} onSubmit={(event) => { event.preventDefault(); mutate(() => request('posRenamePhone', device.id, { label })); }}><input aria-label={english ? 'Short phone label' : 'تسمية قصيرة للهاتف'} maxLength={80} value={label} onChange={(event) => setLabel(event.target.value)} /><Button size="sm" type="submit">{english ? 'Save' : 'حفظ'}</Button></form> : <div className={styles.phoneTitleRow}><strong>{device.label}</strong><button className={styles.renameTriggerBtn} onClick={() => { setEditing(device.id); setLabel(device.label); }}><Pencil size={13} />{english ? 'Rename' : 'تسمية'}</button></div>}<div className={styles.phoneAutoMeta}>{status}</div><div className={styles.phoneStatsRow}><span>{english ? 'Last scan' : 'آخر مسح'}: {device.last_scanned_at ? new Date(timestamp(device.last_scanned_at)).toLocaleString('en-US') : '—'}</span><span>{english ? 'Scans' : 'المسوحات'}: {device.scan_count}</span><span>{Math.max(0, Math.ceil((timestamp(device.expires_at) - now) / 86400000))} {english ? 'days left' : 'أيام متبقية'}</span></div></div></div><Button size="sm" variant="outline" className={styles.disconnectBtn} icon={Unlink} onClick={() => setConfirm(device.id)}>{english ? 'Disconnect' : 'فصل'}</Button></li>;
          })}</ul>
        </div>
      </Modal>
    </>
  );
}
