import { Camera, ImageUp, LoaderCircle, RefreshCw, Trash2, UserRound } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { errorText } from '../lib/answer';
import { photo } from '../lib/api';
import { useDropDown } from '../lib/dropdown';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { removePhoto, takesPhoto, uploadPhoto, type useAccount } from './profile';
import { ACCOUNT_COPY } from './words/account';

/** Who this is: the photo, the name, and how the store reaches them. The session knows it before the account has loaded. */
export function Person({ account }: { account: ReturnType<typeof useAccount> }) {
  const { user } = useSession();
  const person = account.data?.profile ?? user;
  if (!person) return null;
  return (
    <div className="acct-person">
      <Photo limits={account.data?.profile_photo_limits} initials={initialsOf(person)} />
      <div>
        <p className="acct-name"><bdi>{person.first_name} {person.last_name}</bdi></p>
        <p><bdi dir="ltr">{person.email}</bdi></p>
        {person.phone && <p><bdi dir="ltr">{person.phone}</bdi></p>}
      </div>
    </div>
  );
}

/** The first letters of both names. A zero-width non-joiner keeps two Arabic letters from joining into one shape. */
const initialsOf = (person: { first_name: string; last_name: string }) => [person.first_name, person.last_name].map((part) => (part ?? '').trim().charAt(0)).filter(Boolean).join('\u200c').toUpperCase();

/** The photo is a button that opens a small menu (WAI-ARIA menu button). It waits until the server's rules for photos are here. */
function Photo({ limits, initials }: { limits?: { max_bytes: number; types: string[] }; initials: string }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang].photo;
  const { user } = useSession();
  const say = useToast();
  const { box, open, setOpen } = useDropDown<HTMLDivElement>();
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null), button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const url = user?.profile_photo_url ?? null, off = busy || !limits;

  const items = () => [...menu.current!.querySelectorAll<HTMLElement>('[role=menuitem]')];
  const show = (last = false) => { if (off) return; setOpen(true); requestAnimationFrame(() => items().at(last ? -1 : 0)?.focus()); };
  const keys = (event: KeyboardEvent) => {
    const to = { ArrowDown: 1, ArrowUp: -1, Home: 0, End: 0 }[event.key];
    if (event.key === 'Tab') setOpen(false);
    if (to === undefined) return;
    event.preventDefault();
    if (!open) { if (to) show(to < 0); return; }
    const all = items(), at = all.indexOf(document.activeElement as HTMLElement);
    all[event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 : (at + to + all.length) % all.length].focus();
  };
  const megabytes = Math.floor((limits?.max_bytes ?? 0) / 1024 / 1024);
  const invalid: [string, string] = [ACCOUNT_COPY.ar.photo.invalid(megabytes), ACCOUNT_COPY.en.photo.invalid(megabytes)];
  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try { await work(); say({ kind: 'done', text: done }); } catch (error) {
      console.error('Person.photo: the photo did not change', error);
      say({ kind: 'error', text: errorText(error, lang, { byField: { photo: invalid } }) });
    }
    setBusy(false);
  };
  const pick = (picked: File | undefined) => {
    if (!picked || !limits) return;
    if (takesPhoto(picked, limits)) void run(() => uploadPhoto(picked), words.uploaded);
    else say({ kind: 'error', text: words.invalid(megabytes) });
  };
  const leave = () => { setOpen(false); button.current?.focus(); };
  return (
    <div className="acct-photo" ref={box} onKeyDown={keys}>
      <button type="button" ref={button} aria-label={words.change} aria-haspopup="menu" aria-expanded={open} aria-controls="acct-photo-menu" aria-disabled={off || undefined} onClick={() => (open ? setOpen(false) : show())}>
        {url && broken !== url ? <img src={photo(url)} alt="" width={112} height={112} onError={() => setBroken(url)} /> : <span className="acct-initials" aria-hidden="true">{initials || <UserRound />}</span>}
        <span className="acct-camera" aria-hidden="true">{busy ? <LoaderCircle className="acct-turning" /> : <Camera />}</span>
      </button>
      <span className="sr" role="status">{busy ? words.uploading : ''}</span>
      {open && (
        <div className="account-menu acct-menu" id="acct-photo-menu" role="menu" aria-label={words.options} ref={menu}>
          {/* The file chooser opens in the same press, as browsers require. */}
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => { leave(); file.current?.click(); }}>{url ? <RefreshCw aria-hidden /> : <ImageUp aria-hidden />} {url ? words.replace : words.upload}</button>
          {url && <button type="button" role="menuitem" tabIndex={-1} onClick={() => { leave(); void run(removePhoto, words.removed); }}><Trash2 aria-hidden /> {words.remove}</button>}
        </div>
      )}
      <input ref={file} type="file" hidden accept={limits?.types.join(',')} onChange={(event) => { pick(event.target.files?.[0]); event.target.value = ''; }} />
    </div>
  );
}
