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
        const normalized = code.trim().toUpperCase();
        if (!/^QR-DA-\d{3,}$/.test(normalized) || normalized === visible) return null;
        visible = normalized;
        return normalized;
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
