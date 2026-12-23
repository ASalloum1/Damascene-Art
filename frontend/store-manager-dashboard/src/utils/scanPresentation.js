import { STORE_NAME } from '../../../shared/storeBrand.mjs';

const STORE_LABEL = /^QR-DA-\d{3,}$/;

/** True for a Damascene Art product label such as `QR-DA-001` (any letter case). */
export function isStoreLabel(code) {
  return STORE_LABEL.test(String(code).trim().toUpperCase());
}

/** The warning the desktop and phone cameras show for a QR code that is not a product label. */
export function notStoreLabelMessage(english) {
  return english ? `This code is not a ${STORE_NAME} product label.` : `هذا الرمز ليس ملصق منتج من ${STORE_NAME}.`;
}

// ZXing's default callback interval is 500 ms. Three consecutive absence
// observations spanning a second avoid rearming on a single blurred frame.
export function createScanPresentation() {
  let visible = null;
  let absenceStart = null;
  let absenceLast = null;
  let absenceCount = 0;
  const resetAbsence = () => { absenceStart = null; absenceLast = null; absenceCount = 0; };
  return {
    resetAbsence,
    observe(code, error, now) {
      if (code) {
        resetAbsence();
        const trimmed = code.trim();
        const normalized = trimmed.toUpperCase();
        if (!normalized || normalized === visible) return null;
        visible = normalized;
        // A code that is not a store label is reported too, once, so the page can warn about it.
        return STORE_LABEL.test(normalized) ? normalized : trimmed;
      }
      if (error !== 'NotFoundException') { resetAbsence(); return null; }
      if (absenceLast !== null && now - absenceLast > 1500) resetAbsence();
      if (absenceStart === null) absenceStart = now;
      absenceLast = now;
      absenceCount++;
      if (absenceCount >= 3 && now - absenceStart >= 1000) { visible = null; resetAbsence(); }
      return null;
    },
  };
}
