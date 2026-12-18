// State for the «حسابي» profile photo variants (?avatar=A|B|C), shared by the page and ProfilePhoto.jsx.
import { useCallback, useEffect, useState } from 'react';

const VARIANTS = new Set(['A', 'B', 'C']);

/** The photo control the URL asks for, or null for the current look. */
export function readPhotoVariant(search) {
  const value = new URLSearchParams(search).get('avatar')?.toUpperCase();
  return VARIANTS.has(value) ? value : null;
}

/** The photo the person picked, shown from the browser until they leave the page. */
export function useLocalPhoto() {
  const [url, setUrl] = useState(null);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  const choose = useCallback((file) => {
    if (file?.type.startsWith('image/')) setUrl(URL.createObjectURL(file));
  }, []);
  const remove = useCallback(() => setUrl(null), []);
  return { url, choose, remove };
}
