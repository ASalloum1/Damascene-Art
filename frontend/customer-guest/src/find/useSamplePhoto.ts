import { useRef, type MouseEvent } from 'react';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import { PHOTO } from './words/photo';

/** Both ways to try the shop's photo. A missing file or an HTML error page is never uploaded. */
export function useSamplePhoto(search: (file: File) => void) {
  const { lang } = useLang(), say = useToast(), latest = useRef(0);
  return async ({ currentTarget }: MouseEvent<HTMLButtonElement>) => {
    const attempt = ++latest.current;
    const here = () => currentTarget.isConnected && !currentTarget.disabled && latest.current === attempt;
    let photo: Blob;
    try {
      const answer = await fetch('/search/try-this.jpg');
      if (!answer.ok) throw new Error('Sample unavailable');
      photo = await answer.blob();
      if (!photo.size || photo.type !== 'image/jpeg') throw new Error('Invalid sample');
    } catch {
      if (here()) say({ kind: 'error', text: PHOTO[lang].errors.generic });
      return;
    }
    if (here()) search(new File([photo], 'try-this.jpg', { type: photo.type }));
  };
}
