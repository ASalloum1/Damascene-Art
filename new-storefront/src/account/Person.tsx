import { Camera, ImageUp, LoaderCircle, RefreshCw, Trash2, UserRound } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';
import { useDropDown } from '../lib/dropdown';
import { useLang } from '../lib/lang';
import type { useAccount } from './profile';
import type { useAccountHome } from './useAccountHome';
import { useProfilePhoto } from './useProfilePhoto';
import { ACCOUNT_COPY } from './words/account';

type Props = { person: NonNullable<ReturnType<typeof useAccountHome>['person']>; account: ReturnType<typeof useAccount> };
/** Who this is: the photo, the name, and how the store reaches them. */
export function Person({ person, account }: Props) {
  return (
    <div className="acct-person">
      <Photo account={account} />
      <div>
        <p className="acct-name"><bdi>{person.name}</bdi></p>
        <p><bdi dir="ltr">{person.email}</bdi></p>
        {person.phone && <p><bdi dir="ltr">{person.phone}</bdi></p>}
      </div>
    </div>
  );
}

/** The photo is a button that opens a small menu (WAI-ARIA menu button). */
function Photo({ account }: { account: Props['account'] }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang].photo;
  const { chooser, address, onBroken, initials, has, ready, busy, status, accept, choose, picked, remove } = useProfilePhoto(account);
  const { box, open, setOpen } = useDropDown<HTMLDivElement>();
  const button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);

  const items = () => [...menu.current!.querySelectorAll<HTMLElement>('[role=menuitem]')];
  const show = (last = false) => { if (!ready) return; setOpen(true); requestAnimationFrame(() => items().at(last ? -1 : 0)?.focus()); };
  const keys = (event: KeyboardEvent) => {
    const to = { ArrowDown: 1, ArrowUp: -1, Home: 0, End: 0 }[event.key];
    if (event.key === 'Tab') setOpen(false);
    if (to === undefined) return;
    event.preventDefault();
    if (!open) { if (to) show(to < 0); return; }
    const all = items(), at = all.indexOf(document.activeElement as HTMLElement);
    all[event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 : (at + to + all.length) % all.length].focus();
  };
  const leave = () => { setOpen(false); button.current?.focus(); };
  return (
    <div className="acct-photo" ref={box} onKeyDown={keys}>
      <button type="button" ref={button} aria-label={words.change} aria-haspopup="menu" aria-expanded={open} aria-controls="acct-photo-menu" aria-disabled={!ready || undefined} onClick={() => (open ? setOpen(false) : show())}>
        {address ? <img src={address} alt="" width={112} height={112} onError={onBroken} /> : <span className="acct-initials" aria-hidden="true">{initials || <UserRound />}</span>}
        <span className="acct-camera" aria-hidden="true">{busy ? <LoaderCircle className="acct-turning" /> : <Camera />}</span>
      </button>
      <span className="sr" role="status">{status}</span>
      {open && (
        <div className="account-menu acct-menu" id="acct-photo-menu" role="menu" aria-label={words.options} ref={menu}>
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => { leave(); choose(); }}>{has ? <RefreshCw aria-hidden /> : <ImageUp aria-hidden />} {has ? words.replace : words.upload}</button>
          {has && <button type="button" role="menuitem" tabIndex={-1} onClick={() => { leave(); remove(); }}><Trash2 aria-hidden /> {words.remove}</button>}
        </div>
      )}
      <input ref={chooser} type="file" hidden accept={accept} onChange={picked} />
    </div>
  );
}
