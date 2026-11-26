// Standalone Lightweight Employee Personal Phone QR Scanner (390x844 mobile experience)
// for Issue #90 (Wayfinder Map #57).
// Strictly enforces pos:scan scope:
//   - No sidebar, no prices, no discounts, no invoice total, no confirm/print invoice controls.
//   - Continuous camera scan mode with real catalog scan simulation synced live to Laptop POS A.
//   - 1.5s same-SKU debounce shield (different SKU scans accepted immediately).
//   - Web Audio beep + haptic feedback visual pulse.
//   - Pause/Resume camera + automatic camera release on app switch / screen lock while keeping 7-day pairing.
//   - End pairing control with inline confirmation.
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Lock,
  Pause,
  Play,
  QrCode,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Store,
  Unlink,
  Vibrate,
  Volume2,
  VolumeX,
  WifiOff,
  XCircle,
} from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import { displayName, qrCodeFor } from './qrLabelPrototypeUtils.jsx';
import {
  PAIRING_VALIDITY_DAYS,
  SAME_SKU_DEBOUNCE_MS,
  UNKNOWN_TEST_QR,
  currentEpochMs,
  displayPhoneLabel,
  formatClockTime,
  playScanFeedbackTone,
  readinessReasonMessage,
  triggerHapticFeedback,
} from './phonePairingPrototypeState.js';
import styles from './PhonePairingPrototype.module.css';

export default function EmployeePhoneScannerPrototype({
  lang = 'ar',
  locationName,
  products = [],
  pairedPhones = [],
  activePhoneId,
  onSelectPhone,
  laptopReadiness = 'ready',
  onScanFromPhone,
  onToggleCameraPause,
  onEndPairing,
  onRequestPairFromLaptop,
  cartQuantities = {},
  standalone = false,
}) {
  const isEn = lang === 'en';
  const activePhone = pairedPhones.find((p) => p.id === activePhoneId) || pairedPhones[0] || null;
  const isPaired = Boolean(activePhone);
  const cameraPaused = Boolean(activePhone?.cameraPaused);
  const pauseReason = activePhone?.pauseReason || 'manual';

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [feedback, setFeedback] = useState(null); // { kind: 'success'|'warning'|'error'|'debounce', title, detail, at }
  const [scanHistory, setScanHistory] = useState([]);
  const [hapticPulse, setHapticPulse] = useState(false);
  const [reticleFlash, setReticleFlash] = useState(null); // 'success' | 'warn' | null
  const [confirmUnpairForPhoneId, setConfirmUnpairForPhoneId] = useState(null);
  const [debounceInfo, setDebounceInfo] = useState(null); // { phoneId, code, name, untilMs }
  const [tickNow, setTickNow] = useState(() => currentEpochMs());

  const lastScanByPhoneRef = useRef({});
  const confirmUnpair = Boolean(activePhone && confirmUnpairForPhoneId === activePhone.id);
  const activeDebounceInfo = debounceInfo && activePhone && debounceInfo.phoneId === activePhone.id ? debounceInfo : null;

  // Smooth 100ms tick while debounce countdown is active
  useEffect(() => {
    if (!activeDebounceInfo) return undefined;
    const interval = setInterval(() => {
      const now = currentEpochMs();
      setTickNow(now);
      if (now >= activeDebounceInfo.untilMs) {
        setDebounceInfo(null);
      }
    }, 100);
    return () => clearInterval(interval);
  }, [activeDebounceInfo]);

  // Automatic camera release when browser tab is backgrounded / screen locked
  useEffect(() => {
    if (!activePhone || cameraPaused) return undefined;
    const handleVisibility = () => {
      if (document.hidden && !activePhone.cameraPaused) {
        onToggleCameraPause?.(activePhone.id, true, 'background');
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [activePhone, cameraPaused, onToggleCameraPause]);

  function pulseHapticAndFlash(flashKind) {
    setHapticPulse(true);
    setReticleFlash(flashKind);
    setTimeout(() => setHapticPulse(false), 380);
    setTimeout(() => setReticleFlash(null), 420);
  }

  function handleSimulatedScan(rawCode, productForLabel = null) {
    if (!activePhone) return;
    if (cameraPaused) {
      setFeedback({
        kind: 'warning',
        title: isEn ? 'Camera is paused' : 'الكاميرا متوقفة مؤقتاً',
        detail: isEn ? 'Tap Resume Scanning to activate the camera.' : 'اضغط «استئناف المسح» لإعادة تشغيل الكاميرا.',
        at: currentEpochMs(),
      });
      return;
    }

    const now = currentEpochMs();
    const normalized = String(rawCode).trim().toUpperCase();
    const lastForPhone = lastScanByPhoneRef.current[activePhone.id];

    // 1.5-second same-SKU debounce shield (different SKU scans pass immediately!)
    if (
      lastForPhone &&
      lastForPhone.code === normalized &&
      now - lastForPhone.at < SAME_SKU_DEBOUNCE_MS
    ) {
      const remainingSec = ((SAME_SKU_DEBOUNCE_MS - (now - lastForPhone.at)) / 1000).toFixed(1);
      const itemLabel = productForLabel ? displayName(productForLabel, lang) : normalized;
      setDebounceInfo({ phoneId: activePhone.id, code: normalized, name: itemLabel, untilMs: lastForPhone.at + SAME_SKU_DEBOUNCE_MS });
      setTickNow(now);
      if (soundEnabled) playScanFeedbackTone('debounce');
      triggerHapticFeedback('debounce');
      pulseHapticAndFlash('warn');
      setFeedback({
        kind: 'debounce',
        title: isEn ? `Duplicate scan blocked (${remainingSec}s)` : `تم منع التكرار السريع (${remainingSec} ث)`,
        detail: isEn
          ? `${itemLabel} was just scanned. Wait ${remainingSec}s to add another unit, or scan a different item immediately.`
          : `تم مسح «${itemLabel}» للتو. انتظر ${remainingSec} ثانية لإضافة وحدة أخرى، أو امسح صنفاً مختلفاً فوراً.`,
        at: now,
      });
      return;
    }

    const result = onScanFromPhone?.(activePhone.id, normalized);
    if (!result) return;

    if (result.status === 'added' || result.status === 'incremented') {
      lastScanByPhoneRef.current[activePhone.id] = { code: normalized, at: now };
      setDebounceInfo({
        phoneId: activePhone.id,
        code: normalized,
        name: result.productName,
        untilMs: now + SAME_SKU_DEBOUNCE_MS,
      });
      setTickNow(now);
      if (soundEnabled) playScanFeedbackTone('success');
      triggerHapticFeedback('success');
      pulseHapticAndFlash('success');

      const title = isEn
        ? `Added: ${result.productName}`
        : `تمت الإضافة: ${result.productName}`;
      const detail = isEn
        ? `Quantity on laptop invoice: ${result.quantity} (${normalized})`
        : `الكمية في فاتورة اللابتوب: ${result.quantity} (${normalized})`;

      setFeedback({ kind: 'success', title, detail, at: now });
      setScanHistory((prev) => [
        {
          id: `${now}-${normalized}`,
          code: normalized,
          name: result.productName,
          qty: result.quantity,
          status: 'ok',
          at: now,
        },
        ...prev,
      ].slice(0, 5));
      return;
    }

    // Server rejected or warned (stock_limit, not_found, not_ready)
    if (soundEnabled) playScanFeedbackTone('error');
    triggerHapticFeedback('error');
    pulseHapticAndFlash('warn');

    if (result.status === 'not_ready') {
      setFeedback({
        kind: 'error',
        title: isEn ? 'Laptop POS is not ready' : 'شاشة البيع الحضوري غير جاهزة',
        detail: readinessReasonMessage(result.readiness || laptopReadiness, lang),
        at: now,
      });
      setScanHistory((prev) => [
        {
          id: `${now}-${normalized}`,
          code: normalized,
          name: productForLabel ? displayName(productForLabel, lang) : normalized,
          status: 'rejected',
          note: isEn ? 'Laptop not ready' : 'اللابتوب غير جاهز',
          at: now,
        },
        ...prev,
      ].slice(0, 5));
      return;
    }

    if (result.status === 'stock_limit') {
      setFeedback({
        kind: 'warning',
        title: isEn ? 'Branch stock limit reached' : 'بلغت الحد المتاح بالمخزون',
        detail: isEn
          ? `${result.productName} has ${result.available} available in ${locationName} (${result.quantity} already on invoice).`
          : `الرصيد المتاح لـ «${result.productName}» في ${locationName} هو ${result.available} (مضافة بالكامل للفاتورة).`,
        at: now,
      });
      setScanHistory((prev) => [
        {
          id: `${now}-${normalized}`,
          code: normalized,
          name: result.productName,
          status: 'warn',
          note: isEn ? `Max ${result.available}` : `الحد الأقصى ${result.available}`,
          at: now,
        },
        ...prev,
      ].slice(0, 5));
      return;
    }

    // Unknown QR code
    setFeedback({
      kind: 'warning',
      title: isEn ? 'Item code not found in branch' : 'الصنف غير موجود في هذا الفرع',
      detail: isEn
        ? `Code ${normalized} is not registered in ${locationName} catalog.`
        : `الرمز ${normalized} غير موجود في كتالوج ${locationName}.`,
      at: now,
    });
    setScanHistory((prev) => [
      {
        id: `${now}-${normalized}`,
        code: normalized,
        name: normalized,
        status: 'warn',
        note: isEn ? 'Unknown code' : 'رمز غير معروف',
        at: now,
      },
      ...prev,
    ].slice(0, 5));
  }

  const laptopReady = laptopReadiness === 'ready';
  const debounceRemainingSec = activeDebounceInfo
    ? Math.max(0, (activeDebounceInfo.untilMs - tickNow) / 1000).toFixed(1)
    : null;

  return (
    <section
      className={`${styles.phoneViewport} ${standalone ? styles.phoneViewportStandalone : ''}`}
      dir={isEn ? 'ltr' : 'rtl'}
      aria-label={isEn ? 'Employee Phone QR Scanner' : 'شاشة المسح على هاتف الموظف'}
    >
      {/* Compact Phone Top Header — NO sidebar, NO prices, NO menu */}
      <header className={styles.phoneHeader}>
        <div className={styles.phoneHeaderPrimary}>
          <h2 className={styles.phoneTitle}>
            {isPaired
              ? displayPhoneLabel(activePhone)
              : (isEn ? 'Employee QR Scanner' : 'قارئ QR على هاتف الموظف')}
          </h2>
          <span className={styles.phoneBranchSub}>
            <Store size={12} aria-hidden="true" />
            <span>{locationName}</span>
          </span>
        </div>

        {isPaired && (
          <div className={styles.phoneHeaderTools}>
            <span
              className={`${styles.phoneHeaderStatus} ${
                !laptopReady ? styles.phoneHeaderStatusWarn : cameraPaused ? styles.phoneHeaderStatusPaused : ''
              }`}
            >
              <span className={styles.phoneHeaderStatusDot} aria-hidden="true" />
              <span>
                {!laptopReady
                  ? (isEn ? 'Waiting' : 'بانتظار اللابتوب')
                  : cameraPaused
                    ? (isEn ? 'Paused' : 'متوقف')
                    : (isEn ? 'Connected' : 'متصل')}
              </span>
            </span>
            <button
              type="button"
              className={styles.phoneIconBtn}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled
                ? (isEn ? 'Mute scan sound' : 'كتم صوت المسح')
                : (isEn ? 'Enable scan sound' : 'تفعيل صوت المسح')}
              title={soundEnabled ? (isEn ? 'Sound on' : 'الصوت مفعّل') : (isEn ? 'Sound muted' : 'الصوت مكتوم')}
              onClick={() => setSoundEnabled((prev) => !prev)}
            >
              {soundEnabled ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
            </button>
          </div>
        )}
      </header>

      {/* Multi-phone selector bar ONLY when >1 paired phones exist in prototype preview */}
      {pairedPhones.length > 1 && !standalone && (
        <div className={styles.phoneSwitcherStrip} role="group" aria-label={isEn ? 'Switch simulated employee phone' : 'تبديل هاتف الموظف قيد المعاينة'}>
          {pairedPhones.map((phone) => (
            <button
              key={phone.id}
              type="button"
              aria-pressed={phone.id === activePhone?.id}
              className={styles.phoneSwitcherChip}
              onClick={() => onSelectPhone?.(phone.id)}
            >
              <Smartphone size={12} aria-hidden="true" />
              <span>{displayPhoneLabel(phone)}</span>
            </button>
          ))}
        </div>
      )}

      {/* Main Scrollable Phone Body */}
      <div className={styles.phoneBody}>
        {!isPaired ? (
          <div className={styles.unpairedPhoneState}>
            <div className={styles.unpairedIconCircle} aria-hidden="true">
              <WifiOff size={28} />
            </div>
            <h3>{isEn ? 'Phone not paired yet' : 'الهاتف غير مقترن حالياً'}</h3>
            <p>
              {isEn
                ? `Scan the 120-second single-use QR code from Laptop POS to link this personal phone for ${PAIRING_VALIDITY_DAYS} days with scan-only access.`
                : `امسح رمز QR المؤقت (120 ثانية) من شاشة «البيع الحضوري» على اللابتوب لربط هذا الهاتف لمدة ${PAIRING_VALIDITY_DAYS} أيام بصلاحية مسح فقط دون تسجيل دخول المدير.`}
            </p>
            <ul className={styles.unpairedPoints}>
              <li>
                <ShieldCheck size={15} aria-hidden="true" />
                <span>{isEn ? 'No prices, discounts, or invoice confirmation on phone' : 'بدون أسعار أو حسم أو تثبيت فاتورة على الهاتف'}</span>
              </li>
              <li>
                <BatteryCharging size={15} aria-hidden="true" />
                <span>{isEn ? 'Camera releases automatically when leaving the page' : 'تُحرَّر الكاميرا تلقائياً عند مغادرة الصفحة أو قفل الشاشة'}</span>
              </li>
            </ul>
            {onRequestPairFromLaptop && (
              <Button fullWidth icon={QrCode} onClick={onRequestPairFromLaptop}>
                {isEn ? 'Open Pairing QR on Laptop' : 'فتح رمز الاقتران على اللابتوب'}
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Continuous Camera Viewfinder */}
            <div
              className={`${styles.cameraStage} ${
                cameraPaused ? styles.cameraStagePaused : ''
              } ${reticleFlash === 'success' ? styles.cameraFlashSuccess : ''} ${
                reticleFlash === 'warn' ? styles.cameraFlashWarn : ''
              }`}
            >
              <div className={styles.cameraStageTop}>
                <span className={styles.cameraLivePill}>
                  <span className={`${styles.liveDot} ${cameraPaused ? styles.liveDotOff : ''}`} aria-hidden="true" />
                  {cameraPaused
                    ? (isEn ? 'Camera Released' : 'الكاميرا متوقفة')
                    : (isEn ? 'Continuous Scan' : 'مسح متتالي')}
                </span>
                <div className={styles.cameraIndicators}>
                  {hapticPulse && (
                    <span className={styles.hapticChip}>
                      <Vibrate size={12} aria-hidden="true" />
                      <span>{isEn ? 'Vibrate' : 'اهتزاز'}</span>
                    </span>
                  )}
                  {debounceRemainingSec && Number(debounceRemainingSec) > 0 && !cameraPaused && (
                    <span className={styles.debounceChip} dir="ltr">
                      <Clock size={12} aria-hidden="true" />
                      <span>{debounceRemainingSec}s</span>
                    </span>
                  )}
                </div>
              </div>

              {cameraPaused ? (
                <div className={styles.cameraPausedOverlay}>
                  <CameraOff size={28} aria-hidden="true" />
                  <strong>
                    {pauseReason === 'background'
                      ? (isEn ? 'Camera released automatically' : 'تم تحرير الكاميرا تلقائياً')
                      : (isEn ? 'Camera paused to save battery' : 'الكاميرا متوقفة مؤقتاً')}
                  </strong>
                  <p>
                    {pauseReason === 'background'
                      ? (isEn
                        ? 'You switched apps or locked the screen. Your 7-day pairing is still saved.'
                        : 'عند الخروج لتطبيق آخر أو إغلاق الشاشة تتوقف الكاميرا تلقائياً ويبقى الربط الأسبوعي محفوظاً.')
                      : (isEn
                        ? 'Camera sensor is off while your 7-day branch pairing stays active.'
                        : 'الكاميرا مغلقة لتوفير البطارية مع بقاء الربط الأسبوعي محفوظاً.')}
                  </p>
                  <Button
                    size="sm"
                    icon={Play}
                    onClick={() => onToggleCameraPause?.(activePhone.id, false, 'manual')}
                  >
                    {isEn ? 'Resume Scanning' : 'استئناف المسح'}
                  </Button>
                </div>
              ) : (
                <div className={styles.viewfinderBox}>
                  <div className={styles.reticleCorners} aria-hidden="true">
                    <span className={styles.scanLaser} />
                  </div>
                  <div className={styles.viewfinderCaption}>
                    <Camera size={16} aria-hidden="true" />
                    <span>
                      {laptopReady
                        ? (isEn ? 'Aim at any item QR sticker (1.5s repeat guard)' : 'وجّه الكاميرا لملصق الصنف (حاجز تكرار 1.5 ثانية لنفس الصنف)')
                        : (isEn ? 'Camera active, waiting for Laptop POS screen' : 'الكاميرا تعمل بانتظار جاهزية شاشة البيع على اللابتوب')}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Instant Server Feedback Toast Banner */}
            {feedback && (
              <div
                className={`${styles.phoneFeedbackBanner} ${
                  feedback.kind === 'success'
                    ? styles.feedbackSuccess
                    : feedback.kind === 'debounce'
                      ? styles.feedbackDebounce
                      : feedback.kind === 'error'
                        ? styles.feedbackError
                        : styles.feedbackWarning
                }`}
                role={feedback.kind === 'error' || feedback.kind === 'warning' ? 'alert' : 'status'}
              >
                <div className={styles.feedbackIcon} aria-hidden="true">
                  {feedback.kind === 'success' ? (
                    <CheckCircle2 size={18} />
                  ) : feedback.kind === 'debounce' ? (
                    <Clock size={18} />
                  ) : feedback.kind === 'error' ? (
                    <XCircle size={18} />
                  ) : (
                    <AlertTriangle size={18} />
                  )}
                </div>
                <div className={styles.feedbackText}>
                  <strong>{feedback.title}</strong>
                  <span>{feedback.detail}</span>
                </div>
              </div>
            )}

            {/* Simulated Scan Targets (NO PRICES — strictly pos:scan) */}
            <div className={styles.scanPadSection}>
              <div className={styles.scanPadHeading}>
                <h3>{isEn ? 'Simulate Scanning Branch Stickers' : 'محاكاة مسح ملصقات الأصناف'}</h3>
                <span>{isEn ? 'Tap fast twice to test 1.5s guard' : 'اضغط مرتين سريعاً لاختبار حاجز 1.5 ث'}</span>
              </div>

              <div className={styles.scanItemGrid}>
                {products.map((product) => {
                  const code = qrCodeFor(product.id);
                  const inInvoiceQty = cartQuantities[product.id] || 0;
                  const isDebounced = Boolean(
                    activeDebounceInfo && activeDebounceInfo.code === code.toUpperCase() && tickNow < activeDebounceInfo.untilMs
                  );
                  return (
                    <button
                      key={product.id}
                      type="button"
                      className={`${styles.scanItemBtn} ${isDebounced ? styles.scanItemDebounced : ''}`}
                      disabled={cameraPaused}
                      onClick={() => handleSimulatedScan(code, product)}
                    >
                      <div className={styles.scanItemTop}>
                        <span className={styles.scanItemCode} dir="ltr">{code}</span>
                        {inInvoiceQty > 0 && (
                          <span className={styles.scanItemQtyBadge}>
                            {isEn ? `In invoice: ${inInvoiceQty}` : `بالفاتورة: ${inInvoiceQty}`}
                          </span>
                        )}
                      </div>
                      <strong className={styles.scanItemName}>{displayName(product, lang)}</strong>
                      <span className={styles.scanItemMeta}>
                        <ScanLine size={12} aria-hidden="true" />
                        <span>
                          {isDebounced
                            ? (isEn ? `Guard ${debounceRemainingSec}s` : `حماية التكرار ${debounceRemainingSec} ث`)
                            : (isEn ? `Branch avail: ${product.stock}` : `المتاح بالفرع: ${product.stock}`)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Edge-Case Simulators */}
              <div className={styles.edgeTestRow}>
                <button
                  type="button"
                  className={styles.edgeTestBtn}
                  disabled={cameraPaused}
                  onClick={() => handleSimulatedScan(UNKNOWN_TEST_QR)}
                >
                  <AlertTriangle size={13} aria-hidden="true" />
                  <span>
                    {isEn ? 'Scan unknown' : 'رمز غير موجود'}{' '}
                    <bdi dir="ltr">{UNKNOWN_TEST_QR}</bdi>
                  </span>
                </button>
                <button
                  type="button"
                  className={styles.edgeTestBtn}
                  disabled={cameraPaused}
                  onClick={() => onToggleCameraPause?.(activePhone.id, true, 'background')}
                >
                  <Lock size={13} aria-hidden="true" />
                  <span>{isEn ? 'Simulate app switch / lock' : 'محاكاة الخروج لتطبيق آخر'}</span>
                </button>
              </div>
            </div>

            {/* Recent Scans Feed (NO PRICES) */}
            {scanHistory.length > 0 && (
              <div className={styles.recentScansBox}>
                <div className={styles.recentScansHeader}>
                  <h4>{isEn ? 'Recent scans from this phone' : 'آخر المسوحات من هذا الهاتف'}</h4>
                  <span>{scanHistory.length}</span>
                </div>
                <ul className={styles.recentScansList}>
                  {scanHistory.map((entry) => (
                    <li key={entry.id} className={styles.recentScanRow}>
                      <span className={styles.recentScanName}>
                        {entry.status === 'ok' ? (
                          <CheckCircle2 size={14} className={styles.iconOk} aria-hidden="true" />
                        ) : entry.status === 'rejected' ? (
                          <XCircle size={14} className={styles.iconErr} aria-hidden="true" />
                        ) : (
                          <AlertTriangle size={14} className={styles.iconWarn} aria-hidden="true" />
                        )}
                        <span>{entry.name}</span>
                      </span>
                      <span className={styles.recentScanMeta}>
                        {entry.status === 'ok'
                          ? (isEn ? `Qty ${entry.qty}` : `الكمية ${entry.qty}`)
                          : entry.note}
                        {' · '}
                        <span dir="ltr">{formatClockTime(entry.at, lang)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Personal Phone Privacy & Battery Note */}
            <p className={styles.batteryPrivacyNote}>
              <BatteryCharging size={14} aria-hidden="true" />
              <span>
                {isEn
                  ? `Personal phone mode: camera releases automatically when switching apps or locking the screen, while your ${PAIRING_VALIDITY_DAYS}-day pairing stays saved.`
                  : `تُحرَّر الكاميرا تلقائياً عند الخروج لتطبيقات أخرى أو إغلاق الشاشة لتوفير البطارية، مع بقاء الربط الأسبوعي (${PAIRING_VALIDITY_DAYS} أيام) محفوظاً.`}
              </span>
            </p>
          </>
        )}
      </div>

      {/* Bottom Sticky Action Controls (only when paired) */}
      {isPaired && (
        <footer className={styles.phoneFooter}>
          {confirmUnpair ? (
            <div className={styles.phoneConfirmUnpair} role="alert">
              <span>
                {isEn
                  ? 'End pairing for this phone? You will need a new QR from the laptop to reconnect.'
                  : 'إنهاء الربط لهذا الهاتف؟ ستحتاج لمسح رمز QR جديد من اللابتوب لإعادة الربط.'}
              </span>
              <div className={styles.phoneConfirmActions}>
                <Button
                  size="sm"
                  variant="danger"
                  icon={Unlink}
                  onClick={() => {
                    onEndPairing?.(activePhone.id);
                    setConfirmUnpairForPhoneId(null);
                    setFeedback(null);
                    setScanHistory([]);
                  }}
                >
                  {isEn ? 'Confirm End Pairing' : 'تأكيد إنهاء الربط'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setConfirmUnpairForPhoneId(null)}>
                  {isEn ? 'Cancel' : 'تراجع'}
                </Button>
              </div>
            </div>
          ) : (
            <div className={styles.phoneFooterButtons}>
              <Button
                variant={cameraPaused ? 'primary' : 'outline'}
                size="sm"
                icon={cameraPaused ? Play : Pause}
                className={styles.phonePrimaryControl}
                onClick={() => onToggleCameraPause?.(activePhone.id, !cameraPaused, 'manual')}
              >
                {cameraPaused
                  ? (isEn ? 'Resume Scanning' : 'استئناف المسح')
                  : (isEn ? 'Pause Camera' : 'إيقاف الكاميرا مؤقتاً')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                icon={Unlink}
                className={styles.disconnectBtn}
                onClick={() => setConfirmUnpairForPhoneId(activePhone.id)}
              >
                {isEn ? 'End Pairing' : 'إنهاء الربط'}
              </Button>
            </div>
          )}
        </footer>
      )}
    </section>
  );
}
