import { useState } from 'react';
import { Package } from 'lucide-react';
import s from './Thumb.module.css';

/** The small picture at the head of a row, or a glyph when there is none or it did not load. `src` is ready for the browser. */
export default function Thumb({ src, glyph: Glyph = Package, size = 40, className = '' }) {
  const [failed, setFailed] = useState(null);
  const look = `${s.thumb} ${className}`;
  const box = { blockSize: size, inlineSize: size };
  if (!src || failed === src) {
    return <span className={look} style={box}><Glyph size={18} strokeWidth={1.5} aria-hidden="true" /></span>;
  }
  return <img className={look} style={box} src={src} alt="" width={size} height={size} loading="lazy" onError={() => setFailed(src)} />;
}
