// Same rendering as the store-manager QrCodePreview (qrcode, error level Q, 4-module quiet zone).
import { useEffect, useState } from 'react';

export default function QrCodePreview({ value, size = 96, className, label }) {
  const [source, setSource] = useState('');

  useEffect(() => {
    let active = true;
    import('qrcode').then((module) => (module.default || module).toDataURL(value, {
      width: size * 4,
      margin: 4,
      errorCorrectionLevel: 'Q',
      color: { dark: '#000000', light: '#ffffff' },
    })).then((dataUrl) => {
      if (active) setSource(dataUrl);
    }).catch((error) => {
      console.error('QrCodePreview.generate: failed', { message: error?.message });
    });
    return () => { active = false; };
  }, [value, size]);

  if (!source) return <span className={className} style={{ width: size, height: size }} role="img" aria-label={label} />;

  return <img className={className} src={source} width={size} height={size} alt={label} />;
}
