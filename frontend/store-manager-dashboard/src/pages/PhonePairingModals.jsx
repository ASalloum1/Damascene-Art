// Centered Popup Modals (Popup / Modal Window — never side drawers) for Issue #90:
//   1. PairingQrModal: 120s single-use pairing QR, countdown, regenerate, 5-phone cap, live phone scan simulator
//   2. PairedPhonesModal: Manage up to 5 paired employee phones (7-day validity, auto-name + short nickname,
//      last scan time, preview phone, disconnect one, disconnect all, pair another)
import { useState } from 'react';
import {
  AlertTriangle,
  CameraOff,
  Check,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { QrCodeSvg } from './qrLabelPrototypeUtils.jsx';
import {
  MAX_PAIRED_PHONES,
  PAIRING_QR_TTL_SECONDS,
  PAIRING_VALIDITY_DAYS,
  PHONE_DEVICE_PRESETS,
  displayPhoneLabel,
  formatCountdown,
  formatLastScanRelative,
  formatRemainingDays,
} from './phonePairingPrototypeState.js';
import styles from './PhonePairingPrototype.module.css';

export function PairingQrModal({
  isOpen,
  onClose,
  lang = 'ar',
  locationName,
  pairedPhones,
  pairingSession,
  secondsLeft,
  onRegenerate,
  onSimulateExpire,
  onSimulatePair,
  onOpenManage,
  onOpenPhonePreview,
}) {
  const isEn = lang === 'en';
  const atLimit = pairedPhones.length >= MAX_PAIRED_PHONES;
  const isExpired = !pairingSession || pairingSession.status === 'expired' || secondsLeft <= 0;
  const isConsumed = pairingSession?.status === 'consumed';

  const nextPresetIndex = pairedPhones.length % PHONE_DEVICE_PRESETS.length;
  const suggestedPreset = PHONE_DEVICE_PRESETS[nextPresetIndex] || PHONE_DEVICE_PRESETS[0];
  const [selectedPresetOverride, setSelectedPresetOverride] = useState(null);
  const [customNicknameOverride, setCustomNicknameOverride] = useState(null);
  const [justPairedPhone, setJustPairedPhone] = useState(null);

  const selectedPresetId = selectedPresetOverride || suggestedPreset.id;
  const activePreset = PHONE_DEVICE_PRESETS.find((p) => p.id === selectedPresetId) || suggestedPreset;
  const customNickname = customNicknameOverride !== null
    ? customNicknameOverride
    : (isEn ? activePreset.defaultNicknameEn : activePreset.defaultNicknameAr);

  const progressPct = Math.max(0, Math.min(100, (secondsLeft / PAIRING_QR_TTL_SECONDS) * 100));
  const isUrgent = secondsLeft > 0 && secondsLeft <= 20;

  function resetDraft() {
    setSelectedPresetOverride(null);
    setCustomNicknameOverride(null);
    setJustPairedPhone(null);
  }

  function handleCloseModal() {
    resetDraft();
    onClose();
  }

  function handlePresetChange(presetId) {
    setSelectedPresetOverride(presetId);
    const preset = PHONE_DEVICE_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setCustomNicknameOverride(isEn ? preset.defaultNicknameEn : preset.defaultNicknameAr);
    }
  }

  function handleSimulateScan() {
    if (atLimit || isExpired || isConsumed) return;
    const created = onSimulatePair({
      autoName: activePreset.autoName,
      nickname: customNickname.trim(),
    });
    if (created) {
      setJustPairedPhone(created);
      setSelectedPresetOverride(null);
      setCustomNicknameOverride(null);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleCloseModal}
      title={isEn ? 'Pair Employee Phone as QR Scanner' : 'ربط هاتف موظف كقارئ QR'}
      size="md"
      footer={(
        <div className={styles.modalFooterSpread}>
          {pairedPhones.length > 0 ? (
            <Button variant="outline" size="sm" icon={Smartphone} onClick={() => { handleCloseModal(); onOpenManage(); }}>
              {isEn
                ? `Manage Paired (${pairedPhones.length}/${MAX_PAIRED_PHONES})`
                : (<>إدارة الهواتف (<bdi dir="ltr">{pairedPhones.length}/{MAX_PAIRED_PHONES}</bdi>)</>)}
            </Button>
          ) : (
            <span className={styles.footerCapacityHint}>
              {isEn
                ? `Capacity: ${pairedPhones.length} / ${MAX_PAIRED_PHONES} phones`
                : (<>السعة المتاحة: <bdi dir="ltr">{pairedPhones.length} / {MAX_PAIRED_PHONES}</bdi> هواتف</>)}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={handleCloseModal}>
            {isEn ? 'Close' : 'إغلاق'}
          </Button>
        </div>
      )}
    >
      <div className={styles.pairingModalBody} dir={isEn ? 'ltr' : 'rtl'}>
        {atLimit && !justPairedPhone ? (
          <div className={styles.limitReachedBox} role="alert">
            <AlertTriangle size={22} aria-hidden="true" />
            <div>
              <strong>
                {isEn
                  ? `Maximum of ${MAX_PAIRED_PHONES} paired phones reached`
                  : `بلغ الفرع الحد الأقصى (${MAX_PAIRED_PHONES} هواتف مقترنة)`}
              </strong>
              <p>
                {isEn
                  ? 'Disconnect one existing phone before generating a new pairing QR code.'
                  : 'افصل أحد الهواتف المقترنة حالياً لتتمكن من توليد رمز اقتران جديد لفرع ' + locationName + '.'}
              </p>
              <Button size="sm" icon={Smartphone} onClick={() => { onClose(); onOpenManage(); }}>
                {isEn ? 'Open Paired Phones' : 'فتح قائمة الهواتف المقترنة'}
              </Button>
            </div>
          </div>
        ) : justPairedPhone ? (
          <div className={styles.pairedSuccessBox} role="status">
            <div className={styles.pairedSuccessHeader}>
              <CheckCircle2 size={24} aria-hidden="true" />
              <div>
                <strong>
                  {isEn ? 'Phone paired with scan-only access' : 'تم اقتران الهاتف بنجاح بصلاحية مسح فقط'}
                </strong>
                <p>
                  {isEn
                    ? `${displayPhoneLabel(justPairedPhone)} (${justPairedPhone.autoName}) is now linked to ${locationName} for ${PAIRING_VALIDITY_DAYS} days. The single-use QR token has been invalidated.`
                    : `ارتبط «${displayPhoneLabel(justPairedPhone)}» (${justPairedPhone.autoName}) بفرع ${locationName} لمدة ${PAIRING_VALIDITY_DAYS} أيام، وأُبطل رمز الاقتران أحادي الاستخدام فوراً.`}
                </p>
              </div>
            </div>
            <div className={styles.pairedSuccessActions}>
              <Button
                icon={Smartphone}
                onClick={() => {
                  onOpenPhonePreview(justPairedPhone.id);
                  handleCloseModal();
                }}
              >
                {isEn ? 'Open Phone Scanner Preview (390×844)' : 'فتح شاشة المسح على الهاتف (390×844)'}
              </Button>
              {pairedPhones.length < MAX_PAIRED_PHONES && (
                <Button
                  variant="outline"
                  icon={Plus}
                  onClick={() => {
                    resetDraft();
                    onRegenerate();
                  }}
                >
                  {isEn ? 'Pair Another Phone' : 'ربط هاتف آخر'}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className={styles.qrStageCard}>
              <div className={`${styles.qrFrameWrap} ${isExpired ? styles.qrFrameExpired : ''}`}>
                <QrCodeSvg
                  value={pairingSession?.token || 'EXPIRED'}
                  size={176}
                  label={isEn ? 'Single-use phone pairing QR code' : 'رمز QR مؤقت أحادي الاستخدام للاقتران'}
                />
                {isExpired && (
                  <div className={styles.qrExpiredOverlay}>
                    <Clock size={22} aria-hidden="true" />
                    <strong>{isEn ? 'Code expired' : 'انتهت الصلاحية'}</strong>
                  </div>
                )}
              </div>

              <div className={styles.qrStageMeta}>
                <div className={styles.tokenRow}>
                  <span className={styles.tokenCode} dir="ltr">{pairingSession?.token}</span>
                  <span className={styles.scopePill} dir="ltr">pos:scan</span>
                </div>

                <div className={styles.countdownBlock}>
                  <div className={styles.countdownHeader}>
                    <span className={styles.countdownLabel}>
                      <Clock size={14} aria-hidden="true" />
                      {isExpired
                        ? (isEn ? 'Single-use code expired' : 'انتهت مهلة رمز الاقتران')
                        : (isEn ? 'Single-use code valid for' : 'رمز أحادي الاستخدام صالح لمدة')}
                    </span>
                    <strong className={`${styles.countdownClock} ${isUrgent ? styles.countdownUrgent : ''}`} dir="ltr">
                      {formatCountdown(secondsLeft)}
                    </strong>
                  </div>
                  <div className={styles.progressTrack} aria-hidden="true">
                    <div
                      className={`${styles.progressFill} ${isUrgent ? styles.progressUrgent : ''}`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className={styles.qrStageActions}>
                  <Button
                    size="sm"
                    variant={isExpired ? 'primary' : 'outline'}
                    icon={RefreshCw}
                    onClick={onRegenerate}
                  >
                    {isExpired
                      ? (isEn ? 'Generate New Code (120s)' : 'إعادة توليد رمز جديد (120 ثانية)')
                      : (isEn ? 'Regenerate QR' : 'إعادة توليد الرمز')}
                  </Button>
                  {!isExpired && onSimulateExpire && (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={Clock}
                      onClick={onSimulateExpire}
                    >
                      {isEn ? 'Simulate Expiry' : 'محاكاة انتهاء المهلة'}
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className={styles.securityNoteGrid}>
              <div className={styles.securityNoteItem}>
                <ShieldCheck size={16} aria-hidden="true" />
                <span>
                  {isEn
                    ? 'Scan-only permission (pos:scan) for this branch, without manager login on the phone.'
                    : 'صلاحية «مسح فقط» (pos:scan) لفرع ' + locationName + ' دون تسجيل دخول حساب المدير على الهاتف.'}
                </span>
              </div>
              <div className={styles.securityNoteItem}>
                <Clock size={16} aria-hidden="true" />
                <span>
                  {isEn
                    ? `Stays paired for ${PAIRING_VALIDITY_DAYS} days (up to ${MAX_PAIRED_PHONES} phones) and cancels automatically when disconnected or on password change.`
                    : `يمتد الاقتران لـ ${PAIRING_VALIDITY_DAYS} أيام (حتى ${MAX_PAIRED_PHONES} هواتف) ويبقى محفوظاً عبر الفواتير، ويُرفض المسح تلقائياً خارج شاشة البيع الحضوري.`}
                </span>
              </div>
            </div>

            <section className={styles.simulatorBox} aria-label={isEn ? 'Prototype pairing simulation' : 'محاكاة مسح رمز الاقتران'}>
              <div className={styles.simulatorHeader}>
                <strong>{isEn ? 'Simulate Employee Phone Scanning This QR' : 'محاكاة مسح هذا الرمز بهاتف موظف'}</strong>
                <span className={styles.capacityTag}>
                  <bdi dir="ltr">{pairedPhones.length} / {MAX_PAIRED_PHONES}</bdi>{' '}
                  {isEn ? 'linked' : 'مقترنة'}
                </span>
              </div>
              <div className={styles.simulatorFields}>
                <label className={styles.fieldGroup}>
                  <span>{isEn ? 'Employee phone model' : 'جهاز الموظف (تلقائي)'}</span>
                  <select
                    value={selectedPresetId}
                    onChange={(event) => handlePresetChange(event.target.value)}
                  >
                    {PHONE_DEVICE_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>{preset.autoName}</option>
                    ))}
                  </select>
                </label>
                <label className={styles.fieldGroup}>
                  <span>{isEn ? 'Optional short name' : 'تسمية قصيرة (اختياري)'}</span>
                  <input
                    type="text"
                    maxLength={28}
                    value={customNickname}
                    onChange={(event) => setCustomNicknameOverride(event.target.value)}
                    placeholder={isEn ? 'e.g. Ahmad Phone' : 'مثل: هاتف أحمد'}
                  />
                </label>
              </div>
              <Button
                fullWidth
                icon={QrCode}
                disabled={isExpired || atLimit}
                onClick={handleSimulateScan}
              >
                {isEn ? 'Simulate Scanning Pairing QR' : 'محاكاة مسح رمز الاقتران الآن'}
              </Button>
            </section>
          </>
        )}
      </div>
    </Modal>
  );
}

export function PairedPhonesModal({
  isOpen,
  onClose,
  lang = 'ar',
  locationName,
  pairedPhones,
  activePreviewPhoneId,
  nowMs,
  onRenamePhone,
  onDisconnectPhone,
  onDisconnectAll,
  onOpenPairNew,
  onOpenPhonePreview,
}) {
  const isEn = lang === 'en';
  const [editingId, setEditingId] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDisconnectAll, setConfirmDisconnectAll] = useState(false);

  const atLimit = pairedPhones.length >= MAX_PAIRED_PHONES;

  function handleCloseManage() {
    setEditingId(null);
    setConfirmDisconnectAll(false);
    onClose();
  }

  function startEdit(phone) {
    setEditingId(phone.id);
    setDraftName(phone.nickname || '');
  }

  function saveEdit(phoneId) {
    onRenamePhone(phoneId, draftName.trim());
    setEditingId(null);
    setDraftName('');
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleCloseManage}
      title={isEn ? 'Paired Employee Phones' : 'الهواتف المقترنة كقارئ QR'}
      size="lg"
      footer={(
        <div className={styles.modalFooterSpread}>
          <div className={styles.footerActionCluster}>
            <Button
              size="sm"
              icon={Plus}
              disabled={atLimit}
              onClick={() => {
                handleCloseManage();
                onOpenPairNew();
              }}
            >
              {atLimit
                ? (isEn
                  ? `Limit Reached (${MAX_PAIRED_PHONES}/${MAX_PAIRED_PHONES})`
                  : (<>بلغ الحد (<bdi dir="ltr">{MAX_PAIRED_PHONES}/{MAX_PAIRED_PHONES}</bdi>)</>))
                : (isEn ? 'Pair Another Phone' : 'ربط هاتف آخر')}
            </Button>

            {pairedPhones.length > 0 && !confirmDisconnectAll && (
              <Button
                size="sm"
                variant="outline"
                icon={Unlink}
                onClick={() => setConfirmDisconnectAll(true)}
              >
                {isEn ? 'Disconnect All' : 'فصل الكل'}
              </Button>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={handleCloseManage}>
            {isEn ? 'Close' : 'إغلاق'}
          </Button>
        </div>
      )}
    >
      <div className={styles.manageModalBody} dir={isEn ? 'ltr' : 'rtl'}>
        <div className={styles.manageSummaryStrip}>
          <div className={styles.manageSummaryText}>
            <strong>
              {isEn
                ? `${pairedPhones.length} of ${MAX_PAIRED_PHONES} personal phones paired for ${locationName}`
                : `${pairedPhones.length} من أصل ${MAX_PAIRED_PHONES} هواتف شخصية مقترنة بفرع ${locationName}`}
            </strong>
            <span>
              {isEn
                ? `Valid for ${PAIRING_VALIDITY_DAYS} days with pos:scan scope only. Stays active across daily logout and revokes on disconnect or password change.`
                : `صلاحية مسح فقط (pos:scan) لمدة ${PAIRING_VALIDITY_DAYS} أيام. يبقى الربط محفوظاً عند تسجيل الخروج اليومي ويُلغى بالفصل اليدوي أو تغيير كلمة المرور.`}
            </span>
          </div>
          <span className={styles.capacityBadge} dir="ltr">
            {pairedPhones.length} / {MAX_PAIRED_PHONES}
          </span>
        </div>

        {confirmDisconnectAll && (
          <div className={styles.confirmDangerBar} role="alert">
            <span>
              {isEn
                ? `Disconnect all ${pairedPhones.length} paired phones immediately? Their pos:scan tokens will be revoked.`
                : `فصل جميع الهواتف المقترنة (${pairedPhones.length}) فوراً وإلغاء رموز المسح الخاصة بها؟`}
            </span>
            <div className={styles.confirmDangerActions}>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                onClick={() => {
                  onDisconnectAll();
                  setConfirmDisconnectAll(false);
                }}
              >
                {isEn ? 'Confirm Disconnect All' : 'تأكيد فصل الكل'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setConfirmDisconnectAll(false)}>
                {isEn ? 'Cancel' : 'إلغاء'}
              </Button>
            </div>
          </div>
        )}

        {pairedPhones.length === 0 ? (
          <div className={styles.emptyPhonesState}>
            <Smartphone size={26} aria-hidden="true" />
            <strong>{isEn ? 'No employee phones paired yet' : 'لا توجد هواتف مقترنة حالياً'}</strong>
            <p>
              {isEn
                ? 'Generate a 120-second single-use QR code to pair up to 5 employee phones for 7 days.'
                : 'ولّد رمز QR مؤقتاً لمدة 120 ثانية لربط حتى 5 هواتف للموظفين لمدة 7 أيام بدون تسجيل دخول المدير.'}
            </p>
            <Button
              size="sm"
              icon={QrCode}
              onClick={() => {
                onClose();
                onOpenPairNew();
              }}
            >
              {isEn ? 'Pair Phone Scanner' : 'ربط الهاتف كقارئ'}
            </Button>
          </div>
        ) : (
          <ul className={styles.phoneList}>
            {pairedPhones.map((phone) => {
              const isEditing = editingId === phone.id;
              const isPreviewing = activePreviewPhoneId === phone.id;
              const statusText = phone.cameraPaused
                ? (phone.pauseReason === 'background'
                  ? (isEn ? 'Camera auto-released (background)' : 'الكاميرا محرّرة تلقائياً (بالخلفية)')
                  : (isEn ? 'Camera paused' : 'الكاميرا متوقفة مؤقتاً'))
                : (isEn ? 'Connected · Ready' : 'متصل · جاهز للمسح');

              return (
                <li
                  key={phone.id}
                  className={`${styles.phoneRow} ${isPreviewing ? styles.phoneRowActive : ''}`}
                >
                  <div className={styles.phoneRowMain}>
                    <div className={styles.phoneIconWrap} aria-hidden="true">
                      {phone.cameraPaused ? <CameraOff size={18} /> : <Smartphone size={18} />}
                      <span className={`${styles.phoneStatusDot} ${phone.cameraPaused ? styles.dotPaused : styles.dotLive}`} />
                    </div>

                    <div className={styles.phoneIdentity}>
                      {isEditing ? (
                        <form
                          className={styles.inlineRenameForm}
                          onSubmit={(event) => {
                            event.preventDefault();
                            saveEdit(phone.id);
                          }}
                        >
                          <label className="visually-hidden" htmlFor={`rename-${phone.id}`}>
                            {isEn ? 'Short phone label' : 'تسمية قصيرة للهاتف'}
                          </label>
                          <input
                            id={`rename-${phone.id}`}
                            type="text"
                            maxLength={28}
                            value={draftName}
                            autoFocus
                            placeholder={phone.autoName}
                            onChange={(event) => setDraftName(event.target.value)}
                          />
                          <button
                            type="submit"
                            className={styles.iconActionBtnPrimary}
                            aria-label={isEn ? 'Save label' : 'حفظ التسمية'}
                          >
                            <Check size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            aria-label={isEn ? 'Cancel rename' : 'إلغاء التعديل'}
                            onClick={() => setEditingId(null)}
                          >
                            <X size={14} aria-hidden="true" />
                          </button>
                        </form>
                      ) : (
                        <div className={styles.phoneTitleRow}>
                          <strong>{displayPhoneLabel(phone)}</strong>
                          <button
                            type="button"
                            className={styles.renameTriggerBtn}
                            onClick={() => startEdit(phone)}
                            aria-label={(isEn ? 'Rename ' : 'تعديل تسمية ') + displayPhoneLabel(phone)}
                            title={isEn ? 'Edit short name' : 'تعديل التسمية القصيرة'}
                          >
                            <Pencil size={13} aria-hidden="true" />
                            <span>{isEn ? 'Rename' : 'تسمية'}</span>
                          </button>
                        </div>
                      )}

                      <div className={styles.phoneAutoMeta}>
                        <span dir="ltr">{phone.autoName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{statusText}</span>
                      </div>

                      <div className={styles.phoneStatsRow}>
                        <span>
                          {isEn ? 'Last scan: ' : 'آخر مسح: '}
                          <b>{formatLastScanRelative(phone.lastScanAt, nowMs, lang)}</b>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {isEn ? `Scans: ${phone.scanCount}` : `المسوحات: ${phone.scanCount}`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRemainingDays(phone.expiresAt, nowMs, lang)}</span>
                      </div>
                    </div>
                  </div>

                  <div className={styles.phoneRowActions}>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={Smartphone}
                      onClick={() => {
                        onOpenPhonePreview(phone.id);
                        onClose();
                      }}
                    >
                      {isEn ? 'Open Scanner' : 'معاينة الهاتف'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={Unlink}
                      className={styles.disconnectBtn}
                      onClick={() => onDisconnectPhone(phone.id)}
                    >
                      {isEn ? 'Disconnect' : 'فصل'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
