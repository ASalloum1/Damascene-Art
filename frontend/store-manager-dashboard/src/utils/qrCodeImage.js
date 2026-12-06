export const QUIET_ZONE_MODULES = 4;
const PIXELS_PER_MODULE = 12;
export const ERROR_CORRECTION_LEVEL = 'Q';
// Pairing codes are drawn small and scaled by the browser to the displayed size.
export const PAIRING_PIXELS_PER_MODULE = 2;

export async function generateQrCodeImage(value, { pixelsPerModule = PIXELS_PER_MODULE } = {}) {
  const module = await import('qrcode');
  const qr = module.default || module;
  const moduleCount = qr.create(value, { errorCorrectionLevel: ERROR_CORRECTION_LEVEL }).modules.size;
  const width = (moduleCount + QUIET_ZONE_MODULES * 2) * pixelsPerModule;
  const dataUrl = await qr.toDataURL(value, {
    width,
    margin: QUIET_ZONE_MODULES,
    errorCorrectionLevel: ERROR_CORRECTION_LEVEL,
    color: { dark: '#000000', light: '#ffffff' },
  });

  return {
    dataUrl,
    width,
    moduleCount,
    pixelsPerModule,
    quietZoneModules: QUIET_ZONE_MODULES,
  };
}
