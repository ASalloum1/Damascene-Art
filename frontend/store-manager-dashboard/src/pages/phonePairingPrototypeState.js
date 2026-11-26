// Throwaway prototype state, constants, audio/haptic helpers, and cross-tab sync
// for Issue #90 (Wayfinder Map #57): Employee Personal Phone QR Scanner Pairing.
// Strictly uses unified Western/English numerals (0-9) and avoids em dashes in UI copy.

export const MAX_PAIRED_PHONES = 5;
export const PAIRING_QR_TTL_SECONDS = 120;
export const PAIRING_VALIDITY_DAYS = 7;
export const SAME_SKU_DEBOUNCE_MS = 1500;

export const PHONE_DEVICE_PRESETS = [
  { id: 'preset-iphone15', autoName: 'iPhone 15 · Safari', defaultNicknameAr: 'هاتف أحمد', defaultNicknameEn: "Ahmad's Phone" },
  { id: 'preset-s24', autoName: 'Samsung Galaxy S24 · Chrome', defaultNicknameAr: 'هاتف سارة', defaultNicknameEn: "Sara's Phone" },
  { id: 'preset-redmi', autoName: 'Xiaomi Redmi Note 13 · Chrome', defaultNicknameAr: 'هاتف كريم', defaultNicknameEn: "Kareem's Phone" },
  { id: 'preset-pixel8', autoName: 'Google Pixel 8 · Chrome', defaultNicknameAr: 'كاونتر 2', defaultNicknameEn: 'Counter 2' },
  { id: 'preset-iphone14', autoName: 'iPhone 14 · Safari', defaultNicknameAr: 'هاتف نور', defaultNicknameEn: "Nour's Phone" },
];

export const UNKNOWN_TEST_QR = 'QR-DA-999';

export function generatePairingToken() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `PAIR-MDN-${suffix}`;
}

export function formatCountdown(totalSeconds) {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = String(Math.floor(clamped / 60)).padStart(2, '0');
  const secs = String(clamped % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function formatClockTime(ts, lang = 'ar') {
  if (!ts) return lang === 'en' ? 'No scans yet' : 'لم يمسح بعد';
  const date = new Date(ts);
  const hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, '0');
  const secs = String(date.getSeconds()).padStart(2, '0');
  const h12 = String(hours % 12 || 12).padStart(2, '0');
  const suffix = lang === 'en' ? (hours >= 12 ? 'PM' : 'AM') : (hours >= 12 ? 'م' : 'ص');
  return `${h12}:${mins}:${secs} ${suffix}`;
}

export function formatLastScanRelative(ts, nowMs, lang = 'ar') {
  if (!ts) return lang === 'en' ? 'No scans yet' : 'لم يمسح بعد';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 10) return lang === 'en' ? 'Just now' : 'الآن';
  if (diffSec < 60) return lang === 'en' ? `${diffSec}s ago` : `منذ ${diffSec} ثانية`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    if (lang === 'en') return `${diffMin}m ago`;
    if (diffMin === 1) return 'منذ 1 دقيقة';
    return `منذ ${diffMin} دقيقة`;
  }
  return formatClockTime(ts, lang);
}

export function formatConnectedPhonesBadge(count, lang = 'ar') {
  const n = Number(count || 0);
  if (lang === 'en') {
    return n === 1 ? '1 phone connected' : `${n} phones connected`;
  }
  if (n === 1) return '1 هاتف متصل';
  if (n === 2) return '2 هاتف متصل';
  return `${n} هواتف متصلة`;
}

export function formatRemainingDays(expiresAt, nowMs, lang = 'ar') {
  const msLeft = Math.max(0, (expiresAt || nowMs) - nowMs);
  const days = Math.max(1, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));
  if (lang === 'en') {
    return days === 1 ? '1 day left' : `${days} days left`;
  }
  if (days === 1) return 'متبقي 1 يوم';
  if (days === 2) return 'متبقي 2 يوم';
  return `متبقي ${days} أيام`;
}

export function displayPhoneLabel(phone) {
  if (!phone) return '';
  const nick = (phone.nickname || '').trim();
  return nick || phone.autoName;
}

// Gentle Web Audio scan feedback (no external audio assets required)
let sharedAudioCtx = null;

export function playScanFeedbackTone(kind = 'success') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    const now = sharedAudioCtx.currentTime;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);

    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.08);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (kind === 'debounce') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.09);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(310, now);
      osc.frequency.setValueAtTime(240, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.21);
    }
  } catch {
    // Ignore audio context errors in restricted environments
  }
}

export function triggerHapticFeedback(kind = 'success') {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (kind === 'success') navigator.vibrate(35);
      else if (kind === 'debounce') navigator.vibrate(15);
      else navigator.vibrate([45, 40, 45]);
    }
  } catch {
    // Ignore unsupported vibration API
  }
}

export function readinessReasonMessage(readiness, lang = 'ar') {
  const isEn = lang === 'en';
  switch (readiness) {
    case 'review':
      return isEn
        ? 'Laptop POS is currently reviewing invoice prices. Scan safely rejected; finish or return to invoice first.'
        : 'شاشة البيع الحضوري في مرحلة مراجعة الأسعار حالياً. رُفض المسح بأمان حتى تعود للفاتورة.';
    case 'receipt':
      return isEn
        ? 'Laptop POS is displaying a printed receipt. Start a new sale on the laptop before scanning.'
        : 'شاشة اللابتوب تعرض إيصال الفاتورة حالياً. ابدأ بيعاً جديداً على اللابتوب قبل المسح.';
    case 'confirmed':
      return isEn
        ? 'The previous sale is already confirmed. Start a new sale on the laptop to continue scanning.'
        : 'تم تثبيت الفاتورة السابقة على اللابتوب. اضغط «بيع جديد» هناك قبل مسح أصناف جديدة.';
    case 'away':
      return isEn
        ? 'In-Store Sale (POS A) is not open on the laptop right now. Scan safely rejected so nothing queues by mistake.'
        : 'شاشة «البيع الحضوري» غير مفتوحة على اللابتوب حالياً. رُفض المسح بأمان لمنع تراكم مسوحات بالخطأ.';
    case 'logged_out':
      return isEn
        ? 'Laptop session is signed out. Your 7-day pairing stays saved, and scanning resumes once the manager signs in and opens POS.'
        : 'جلسة اللابتوب مسجّلة خروجاً حالياً. يبقى ربطك الأسبوعي محفوظاً، ويُقبل المسح فور عودة المدير وفتح «البيع الحضوري».';
    default:
      return isEn ? 'Laptop POS is ready.' : 'شاشة البيع الحضوري جاهزة للمسح.';
  }
}

export const SYNC_CHANNEL_NAME = 'damascene-qr-phone-pairing-v1';
export const SYNC_STORAGE_KEY = 'damascene-qr-phone-pairing-snapshot-v1';

export function currentEpochMs() {
  return Date.now();
}

export function readSyncSnapshot() {
  try {
    const raw = localStorage.getItem(SYNC_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function createSyncBridge(onMessage) {
  let channel = null;
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    channel.onmessage = (event) => {
      if (event?.data) onMessage(event.data);
    };
  }
  const onStorage = (event) => {
    if (event.key === SYNC_STORAGE_KEY && event.newValue) {
      try {
        onMessage({ type: 'snapshot', payload: JSON.parse(event.newValue) });
      } catch {
        // Ignore malformed storage payload
      }
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return {
    post(message) {
      try {
        channel?.postMessage(message);
      } catch {
        // Ignore closed channel errors
      }
    },
    saveSnapshot(snapshot) {
      try {
        localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(snapshot));
      } catch {
        // Ignore storage quota errors
      }
    },
    readSnapshot() {
      try {
        const raw = localStorage.getItem(SYNC_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    close() {
      channel?.close();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    },
  };
}
