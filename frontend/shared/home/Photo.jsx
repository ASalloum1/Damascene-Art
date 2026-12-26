import { useState } from 'react';
import { Package } from 'lucide-react';
import { useHome } from './homeContext.js';
import s from './Home.module.css';

/** The product's picture in a row, or the glyph of the work when there is none or it did not load. */
export default function Photo({ src, glyph: Glyph = Package }) {
  const { imageUrl } = useHome();
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) {
    return <span className={s.photo}><Glyph size={18} strokeWidth={1.5} aria-hidden="true" /></span>;
  }
  return <img className={s.photo} src={imageUrl(src)} alt="" width="40" height="40" loading="lazy" onError={() => setFailed(src)} />;
}
