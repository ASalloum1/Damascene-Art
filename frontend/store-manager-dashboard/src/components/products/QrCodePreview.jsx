import { useEffect, useState } from 'react';
import { generateQrCodeImage } from '../../utils/qrCodeImage.js';

export default function QrCodePreview({ value, size = 96, className, label }) {
  const [source, setSource] = useState('');

  useEffect(() => {
    let active = true;
    generateQrCodeImage(value).then((result) => {
      if (active) setSource(result.dataUrl);
    }).catch((error) => {
      console.error('QrCodePreview.generate: failed', { message: error?.message });
    });
    return () => { active = false; };
  }, [value]);

  if (!source) return <span className={className} style={{ width: size, height: size }} role="img" aria-label={label} />;

  return <img className={className} src={source} width={size} height={size} alt={label} />;
}
