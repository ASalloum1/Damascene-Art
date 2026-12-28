import { useRef, useState, type ChangeEvent } from 'react';
import { errorText } from '../lib/answer';
import { photo } from '../lib/api';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { removePhoto, takesPhoto, uploadPhoto, type useAccount } from './profile';
import { ACCOUNT_COPY } from './words/account';

/** The first letters of both names. A zero-width non-joiner keeps two Arabic letters from joining into one shape. */
const initialsOf = (names: (string | undefined)[]) => names.map((name) => (name ?? '').trim().charAt(0)).filter(Boolean).join('\u200c').toUpperCase();

/** The customer's own photo, which the store shows beside their name. */
export function useProfilePhoto({ data }: ReturnType<typeof useAccount>) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang].photo;
  const { user } = useSession();
  const say = useToast();
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState<string | null>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const limits = data?.profile_photo_limits, who = data?.profile ?? user, stored = user?.profile_photo_url ?? null, off = busy || !limits;
  const megabytes = Math.floor((limits?.max_bytes ?? 0) / 1024 / 1024);

  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try { await work(); say({ kind: 'done', text: done }); } catch (error) {
      console.error('useProfilePhoto.run: the photo did not change', error);
      say({ kind: 'error', text: errorText(error, lang, { byField: { photo: [ACCOUNT_COPY.ar.photo.invalid(megabytes), ACCOUNT_COPY.en.photo.invalid(megabytes)] } }) });
    }
    setBusy(false);
  };
  return {
    /** For an <img>, or null: there is none, or it did not load. Then `initials`, which are '' for a customer without a name. */
    address: stored && stored !== broken ? photo(stored) : null, onBroken: () => setBroken(stored),
    initials: initialsOf([who?.first_name, who?.last_name]),
    /** There is a photo, also when it did not load: it can be replaced or removed. */
    has: stored !== null,
    /** False until the server's rules for photos are here, and while one is being saved. */
    ready: !off, busy,
    /** «اختر صورة JPEG أو PNG أو WebP لا يتجاوز حجمها 5 ميغابايت.», or '' before the rules are here. */
    rule: limits ? words.invalid(megabytes) : '',
    /** For a polite status that is always on the page. */
    status: busy ? words.uploading : '',
    /** The ref of a hidden `<input type="file">`, with `accept` and `onChange={picked}`. */
    chooser, accept: limits?.types.join(','),
    /** Opens the chooser. In the press itself, as browsers require. */
    choose: () => { if (!off) chooser.current?.click(); },
    picked: (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = ''; // so that the same photo can be chosen again
      if (!file || !limits || busy) return;
      if (takesPhoto(file, limits)) void run(() => uploadPhoto(file), words.uploaded);
      else say({ kind: 'error', text: words.invalid(megabytes) });
    },
    remove: () => { if (!off) void run(removePhoto, words.removed); },
  };
}
