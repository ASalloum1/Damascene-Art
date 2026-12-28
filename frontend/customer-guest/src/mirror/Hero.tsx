import { Camera, CameraOff, ChevronLeft, ChevronRight, ImagePlus, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { shownOf, type MatchShown } from '../find/matching';
import { useSamplePhoto } from '../find/useSamplePhoto';
import type { Match } from '../find/usePhotoSearch';
import { PHOTO } from '../find/words/photo';
import { api, ApiError, shop, type Piece } from '../lib/api';
import { passFocus } from '../lib/focus';
import { onCustomerDeparture } from '../lib/customer';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import { Dialog } from '../parts/Dialog';
import { MirrorStage } from './MirrorStage';

type Seen = { url: string; piece: Pick<MatchShown, 'id' | 'name' | 'price' | 'inStock'> | null }; // null: the visitor's own picture
type Guest = { url: string; match: Match | null };
type Search = { state: 'busy' | 'none' | 'failed' | 'done'; matches: Match[]; note?: string };
type Look = 'off' | 'told' | 'asking' | 'on' | 'refused' | 'missing';

/** One of each category after another, so every turn of the mirror brings another kind of piece. */
function mixed(pieces: Piece[]) {
  const groups = new Map<number, Piece[]>();
  for (const piece of pieces) if (piece.images.length) groups.set(piece.category?.id ?? 0, [...(groups.get(piece.category?.id ?? 0) ?? []), piece]);
  const rows = [...groups.values()].sort((a, b) => b.length - a.length);
  const out: Piece[] = [];
  for (let i = 0; out.length < pieces.length && i < pieces.length; i += 1) for (const row of rows) if (row[i]) out.push(row[i]);
  return out;
}
/** The next page opens out of the glass: its circle grows from where the glass stands now. */
function throughGlass(hero: HTMLElement | null) {
  const slot = hero?.querySelector('.mirror-slot')?.getBoundingClientRect(), root = document.documentElement;
  if (!slot) return;
  root.style.setProperty('--glass-x', `${Math.round(slot.left + slot.width / 2)}px`);
  root.style.setProperty('--glass-y', `${Math.round(slot.top + slot.height * (400 / 1300))}px`);
  root.style.setProperty('--glass-r', `${Math.round(slot.height * (245 / 1300))}px`);
  root.dataset.through = 'glass';
  setTimeout(() => { delete root.dataset.through; }, 1600);
}
const mod = (n: number, m: number) => ((n % m) + m) % m;
const MAX_PHOTO = 10 * 1024 * 1024;

export function Hero() {
  const { t, lang, dir } = useLang();
  const { data: all, failed, retry } = useLoad('pieces', shop.all);
  const row = useMemo(() => mixed(all ?? []), [all]);
  const [at, setAt] = useState(0);
  const [guests, setGuests] = useState<ReadonlyMap<number, Guest>>(new Map()); // pictures put into the row by a photo search
  const [search, setSearch] = useState<Search | null>(null);
  const [look, setLook] = useState<Look>('off');
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const hero = useRef<HTMLElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const asked = useRef(0);
  const previews = useRef(new Set<string>());
  const looking = useRef(0), live = useRef<MediaStream | null>(null);

  useEffect(() => {
    const urls = previews.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
      live.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  useEffect(() => {
    const shown = new Set(Array.from(guests.values(), (guest) => guest.url));
    for (const url of previews.current) if (!shown.has(url)) {
      URL.revokeObjectURL(url);
      previews.current.delete(url);
    }
  }, [guests]);

  // Sold-out products are found too. Their English names are in a list of their own.
  const { data: soldOut } = useLoad(lang === 'en' && search?.matches.some(({ product }) => !product.in_stock) ? 'sold-out' : null, shop.soldOut);
  const shownAs = useCallback((match: Match) => shownOf(match, [...(all ?? []), ...(soldOut ?? [])], lang), [all, soldOut, lang]);
  const seenAt = useCallback((index: number): Seen | undefined => {
    const guest = guests.get(index);
    if (guest) return { url: guest.url, piece: guest.match && shownAs(guest.match) };
    const piece = row.length ? row[mod(index, row.length)] : undefined;
    return piece && { url: piece.images[0], piece: { id: piece.id, name: nameOf(piece, lang), price: piece.price, inStock: true } };
  }, [guests, row, shownAs, lang]);
  const pictureAt = useCallback((index: number) => seenAt(index)?.url, [seenAt]);
  const now = seenAt(at);

  const stopLooking = useCallback(() => {
    looking.current += 1;
    live.current?.getTracks().forEach((track) => track.stop());
    live.current = null;
    setCamera(null);
  }, []);
  const turn = (by: 1 | -1) => { if (camera) { stopLooking(); setLook('off'); } setAt((index) => index + by); };

  // The camera never runs behind the visitor's back: leaving the first screen or the tab turns it off.
  useEffect(() => {
    if (!camera || !hero.current) return;
    const off = () => { stopLooking(); setLook('off'); };
    const watch = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) off(); });
    const hidden = () => { if (document.hidden) off(); };
    watch.observe(hero.current);
    document.addEventListener('visibilitychange', hidden);
    return () => { watch.disconnect(); document.removeEventListener('visibilitychange', hidden); };
  }, [camera, stopLooking]);

  /** Nobody meets the browser's question about the camera without knowing why. Whoever allowed it before is not asked again. */
  const lookIn = async () => {
    if (camera) { stopLooking(); setLook('off'); return; }
    const attempt = ++looking.current;
    const allowed = await navigator.permissions?.query({ name: 'camera' as PermissionName }).then((answer) => answer.state === 'granted', () => false);
    if (!hero.current || attempt !== looking.current || document.hidden) return;
    if (allowed) void openCamera(); else setLook('told');
  };
  const openCamera = async () => {
    const attempt = ++looking.current;
    setLook('asking');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 } }, audio: false });
      if (!hero.current || attempt !== looking.current || document.hidden) {
        stream.getTracks().forEach((track) => track.stop());
        if (hero.current && attempt === looking.current) setLook('off');
        return;
      }
      live.current = stream;
      setCamera(stream);
      setLook('on');
    } catch (error) {
      if (attempt === looking.current) setLook(error instanceof DOMException && error.name === 'NotAllowedError' ? 'refused' : 'missing');
    }
  };

  const show = async (file: File) => {
    stopLooking();
    setLook('off');
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { asked.current += 1; setSearch({ state: 'failed', matches: [], note: t('اختر صورة بصيغة JPEG أو PNG أو WebP.', 'Choose a JPEG, PNG or WebP photo.') }); return; }
    const turnNumber = (asked.current += 1);
    const place = at + 1;
    const url = URL.createObjectURL(file);
    previews.current.add(url);
    setGuests((map) => new Map(map).set(place, { url, match: null }));
    setAt(place);
    setSearch({ state: 'busy', matches: [] });
    const fail = (note: string) => { if (asked.current === turnNumber) setSearch({ state: 'failed', matches: [], note }); };
    if (file.size > MAX_PHOTO) { fail(t('الصورة أكبر من 10 ميغابايت. اختر صورة أصغر.', 'The photo is larger than 10 MB. Choose a smaller one.')); return; }
    try {
      const form = new FormData();
      form.append('file', file);
      const [answer] = await Promise.all([api<{ results: Match[] }>('/visual-search', { method: 'POST', form }), new Promise((done) => setTimeout(done, 900))]);
      if (asked.current !== turnNumber) return;
      const matches = answer.results.filter((match) => shownAs(match).picture).slice(0, 5);
      setSearch({ state: matches.length ? 'done' : 'none', matches });
      if (matches.length) reveal(matches[0], place + 1);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      if (error instanceof ApiError && error.status === 429) fail(t('بحثت كثيراً خلال دقيقة. انتظر قليلاً ثم جرّب.', 'That was many searches in a minute. Wait a little, then try again.'));
      else if (code === 'unsupported_file') fail(t('اختر صورة بصيغة JPEG أو PNG أو WebP.', 'Choose a JPEG, PNG or WebP photo.'));
      else if (code === 'file_too_large') fail(t('الصورة أكبر من 10 ميغابايت. اختر صورة أصغر.', 'The photo is larger than 10 MB. Choose a smaller one.'));
      else fail(t('البحث بالصورة متوقف الآن. جرّب بعد قليل، أو تصفّح المتجر.', 'Photo search is not working right now. Try again soon, or browse the shop.'));
    }
  };
  const reveal = (match: Match, index: number) => {
    setGuests((map) => new Map(map).set(index, { url: shownAs(match).picture!, match }));
    setAt(index);
  };
  const trySample = useSamplePhoto(show);
  const backToRow = () => { asked.current += 1; setSearch(null); setGuests(new Map()); setAt((index) => index + 1); };
  useEffect(() => onCustomerDeparture(() => {
    stopLooking();
    setLook('off');
    asked.current += 1;
    setSearch(null);
    setGuests(new Map());
  }), [stopLooking]);

  const go = useNavigate();
  const enter = () => { if (!now?.piece || camera) return; throughGlass(hero.current); void go(`/products/${now.piece.id}`, { viewTransition: true }); };

  const name = now?.piece?.name ?? null;
  const [Back, Forward] = dir === 'rtl' ? [ChevronRight, ChevronLeft] : [ChevronLeft, ChevronRight];
  return (
    <section ref={hero} className="hero" aria-label={t('المرآة', 'The mirror')}>
      <MirrorStage at={at} pictureAt={pictureAt} camera={camera} onTurn={turn} onEnter={enter}
        label={camera ? t('مرآة يد مطعّمة بالصدف، وفيها صورتك من الكاميرا', 'A hand mirror inlaid with shell, showing you from your camera')
          : name ? t(`مرآة يد مطعّمة بالصدف، وفيها ${name}`, `A hand mirror inlaid with shell, showing: ${name}`) : t('مرآة يد مطعّمة بالصدف', 'A hand mirror inlaid with shell')} />
      <div className="hero-words">
        <h1>{t('المتجر كلّه في مرآة', 'The whole shop in one mirror')}</h1>
        <p className="hero-lead">{t('نبيع صناديق وصواني وشناتي من الخشب المطعّم، وفازات قيشاني، صُنعت باليد في سوريا.', 'We sell boxes, trays and bags of inlaid wood, and ceramic vases, made by hand in Syria.')}</p>
        <Link className="solid hero-shop" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link>

        <div className="hero-now" aria-live="polite">
          {camera ? <p className="hero-note">{t('هذا أنت. الصورة تبقى على جهازك، لا نحفظها ولا نرسلها.', 'This is you. The picture stays on your device: we neither keep it nor send it.')}</p>
            : search?.state === 'busy' ? <p className="hero-note">{t('تبحث عن أقرب المنتجات إلى صورتك…', 'Looking for the products closest to your photo…')}</p>
              : search?.state === 'none' ? <p className="hero-note">{t('لا يوجد منتج يشبه هذه الصورة. جرّب صورة أوضح للمنتج وحده.', 'No product looks like this photo. Try a clearer one of the product alone.')}</p>
                : search?.state === 'failed' ? <p className="hero-note">{search.note}</p>
                  : failed ? <p className="hero-note">{t('لم تصل المنتجات من الخادم.', 'The products did not arrive from the server.')} <button className="link" onClick={retry}>{t('حاول مجدداً', 'Try again')}</button></p>
                    : now?.piece && <Link className="hero-piece" to={`/products/${now.piece.id}`} viewTransition onClick={() => throughGlass(hero.current)}><span>{name}</span> {now.piece.inStock ? <Money amount={now.piece.price} /> : <span>{PHOTO[lang].outOfStock}</span>}</Link>}
        </div>

        {search?.state === 'done' && !camera && (
          <div className="hero-matches">
            <p id="closest">{t('الأقرب إلى صورتك', 'Closest to your photo')}</p>
            <ul aria-labelledby="closest">
              {search.matches.map((match) => {
                const { id, name: called, picture } = shownAs(match);
                return <li key={id}><button aria-pressed={now?.piece?.id === id} onClick={() => reveal(match, at + 1)} aria-label={called}><img {...photoProps(picture!, '60px')} alt="" width={60} height={60} /></button></li>;
              })}
            </ul>
          </div>
        )}

        <div className="hero-verbs">
          {search && search.state !== 'busy'
            ? <button className="outline" onClick={(event) => { passFocus(event, '.turn-pair .outline'); backToRow(); }}><RotateCw aria-hidden /> {t('ارجع إلى المنتجات', 'Back to the products')}</button>
            : (
              <span className="turn-pair">
                <button className="round" onClick={() => turn(-1)} aria-label={t('المنتج السابق', 'Previous product')}><Back aria-hidden /></button>
                <button className="outline" onClick={() => turn(1)}>{t('لُفّ المرآة', 'Turn the mirror')} <Forward aria-hidden /></button>
              </span>
            )}
          <button className="outline" aria-pressed={Boolean(camera)} onClick={lookIn} disabled={look === 'asking'}>{camera ? <CameraOff aria-hidden /> : <Camera aria-hidden />} {camera ? t('أطفئ الكاميرا', 'Turn the camera off') : t('انظر فيها', 'Look into it')}</button>
          <button className="outline" onClick={() => picker.current?.click()} disabled={search?.state === 'busy'}><ImagePlus aria-hidden /> {t('أرِها صورة', 'Show it a photo')}</button>
          <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void show(file); }} />
        </div>
        {look === 'told' && (
          <Dialog title={t('ترى نفسك في المرآة', 'See yourself in the mirror')} onClose={() => setLook('off')}>
            <div className="dialog-words"><p>{t('نفتح كاميرا جهازك، وتظهر صورتك في زجاج المرآة. سيسألك المتصفح أولاً إن كنت تسمح بذلك.', 'We open the camera of your device, and you appear in the glass. Your browser asks first whether you allow it.')}</p>
              <p><strong>{t('الصورة تبقى على جهازك، لا نحفظها ولا نرسلها.', 'The picture stays on your device: we neither keep it nor send it.')}</strong></p></div>
            <div className="dialog-do"><button type="button" className="solid" onClick={() => void openCamera()}><Camera aria-hidden /> {t('افتح الكاميرا', 'Open the camera')}</button><button type="button" className="outline" onClick={() => setLook('off')}>{t('ليس الآن', 'Not now')}</button></div>
          </Dialog>
        )}
        <p className="hero-small" role={look === 'refused' || look === 'missing' ? 'alert' : undefined}>
          {look === 'refused' ? t('المتصفح منع الكاميرا. اسمح بها من شريط العنوان ثم حاول.', 'The browser blocked the camera. Allow it from the address bar, then try again.')
            : look === 'missing' ? t('لا توجد كاميرا متاحة على هذا الجهاز.', 'No camera is available on this device.')
              : <>{t('أرِها صورة منتج يعجبك، وتريك أقرب المنتجات إليه.', 'Show it a photo of a product you like, and it shows you the closest ones.')} <button className="link" onClick={trySample} disabled={search?.state === 'busy'}>{t('جرّب بهذه الصينية', 'Try it with this tray')}</button></>}
        </p>
      </div>
    </section>
  );
}
