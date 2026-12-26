import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { Dialog } from '@base-ui/react/dialog';
import { ArrowLeft, Bell, CornerDownLeft, Package, Search, ShoppingCart, Undo2, UserRound, X } from 'lucide-react';
import { AuthPreferencesContext } from '../authPreferencesContext.js';
import { countWords } from '../countWords.mjs';
import { SessionHeldContext } from '../sessionHeld.js';
import Button from '../ui/Button.jsx';
import Thumb from '../ui/Thumb.jsx';
import { hasDraft } from '../staff-orders/useDraftNavigation.js';
import { useStaffDark } from '../useStaffDark.js';
import { groupMenu, PAGE_ICONS } from './menuGroups.js';
import { foundGroups, listsOf, namesOf, readRecent, rememberRecent, startGroups } from './quickSearch.mjs';
import s from './QuickSearch.module.css';

const FRESH_MS = 60_000;
const GLYPHS = { order: ShoppingCart, task: Package, product: Package, customer: UserRound, staff: UserRound, all: ArrowLeft };
const PAGE_GLYPHS = { ...PAGE_ICONS, notifications: Bell, profile: UserRound, returns: Undo2 };

/** The role's lists, read when the search opens and again once they are a minute old. The older ones stay in use until then. */
function useLists(open, role, load) {
  const [state, setState] = useState({ lists: {}, waiting: [], failed: [] });
  const readAt = useRef(new Map());
  const read = useCallback((names) => {
    if (!names.length) return;
    for (const name of names) readAt.current.set(name, Date.now());
    setState((now) => ({ ...now, waiting: [...now.waiting, ...names], failed: now.failed.filter((name) => !names.includes(name)) }));
    for (const name of names) {
      load(name).then(
        (rows) => setState((now) => ({ ...now, lists: { ...now.lists, [name]: rows ?? [] }, waiting: now.waiting.filter((item) => item !== name) })),
        (error) => {
          console.error('QuickSearch.read: a list did not load', { list: name, status: error?.status });
          readAt.current.delete(name);
          setState((now) => ({ ...now, waiting: now.waiting.filter((item) => item !== name), failed: [...now.failed, name] }));
        },
      );
    }
  }, [load]);
  useEffect(() => {
    if (open) read(listsOf(role).filter((name) => Date.now() - (readAt.current.get(name) ?? 0) > FRESH_MS));
  }, [open, role, read]);
  return { ...state, retry: () => read(state.failed) };
}

/**
 * The quick search over the page (#404): pages, and the records of the lists a role already has. It only opens things.
 *
 * @param {{ current: Element }} cameFrom — what had the focus before the search
 * @param {{ t, items, active, identity: { role, id }, navigate }} ui — from the shell
 * @param {(list: string) => Promise<object[]>} load — one of the role's lists, by its name in `quickSearch.mjs`
 * @param {(path: string) => string} imageUrl
 */
export default function QuickSearch({ open, close, cameFrom, ui, load, imageUrl }) {
  const { t, active, identity, navigate } = ui;
  const items = useMemo(() => groupMenu(ui.items).flatMap((group) => group.items), [ui.items]);
  const { role } = identity;
  const { theme, language: lang } = useContext(AuthPreferencesContext).preferences;
  const dark = useStaffDark(theme);
  const held = useContext(SessionHeldContext);
  const { lists, waiting, failed, retry } = useLists(open, role, load);
  const [typed, setTyped] = useState('');
  const words = typed.trim();
  const [recent, setRecent] = useState([]);
  const [shown, setShown] = useState(false);
  const popup = useRef(null);
  const input = useRef(null);
  const chosen = useRef(null);

  // Every opening starts empty, with what was opened last.
  if (open !== shown) {
    setShown(open);
    if (open) {
      setTyped('');
      setRecent(readRecent(identity));
    }
  }

  const groups = useMemo(() => {
    const from = { role, items, lists, t: (ar, en) => (lang === 'en' ? en : ar), lang };
    return words ? foundGroups({ ...from, typed: words }) : startGroups({ ...from, active, recent });
  }, [role, items, active, lists, lang, words, recent]);
  const total = groups.reduce((sum, group) => sum + (group.total ?? group.items.length), 0);
  const firstRead = waiting.filter((name) => !lists[name]);
  // The room of the records opened last is kept while their lists are on the way, so the pages do not jump.
  const heldRows = !words && recent.length > 0 && firstRead.length > 0 && groups[0]?.id !== 'recent' ? recent.length : 0;

  function go(item) {
    if (item.kind !== 'page' && item.kind !== 'all') rememberRecent(identity, item);
    // Typed text raises a question first. It waits until the search is gone and the focus is back in the text.
    const asks = hasDraft();
    chosen.current = { go: item.go, asks };
    close();
    if (!asks) navigate(...item.go);
  }

  function closed() {
    const left = chosen.current;
    chosen.current = null;
    if (left?.asks) {
      cameFrom.current?.focus();
      navigate(...left.go);
    } else if (left && (document.activeElement === document.body || popup.current?.contains(document.activeElement))) {
      document.getElementById('main-content').focus({ preventScroll: true });
    }
  }

  return (
    <Dialog.Root open={open && !held} onOpenChange={(next) => { if (!next) close(); }} onOpenChangeComplete={(next) => { if (!next) closed(); }}>
      <Dialog.Portal>
        <Dialog.Viewport className={s.veil} data-staff-modal={dark ? 'dark' : 'light'} data-auth-theme={theme} lang={lang} dir={lang === 'en' ? 'ltr' : 'rtl'}>
          <Dialog.Popup ref={popup} className={s.box} data-testid="quick-search" aria-label={t('بحث سريع', 'Quick search')} initialFocus={input} finalFocus={() => !chosen.current}>
            <Autocomplete.Root
              inline open items={groups} filter={null} autoHighlight="always" keepHighlight
              value={typed} itemToStringValue={(item) => item.title}
              onValueChange={(value, { reason }) => { if (reason !== 'item-press') setTyped(value); }}
            >
              <div className={s.top}>
                <Search size={20} strokeWidth={1.75} aria-hidden="true" />
                <Autocomplete.Input ref={input} className={s.input} dir="auto" type="search" enterKeyHint="go" autoComplete="off" spellCheck={false}
                  aria-label={t('بحث سريع', 'Quick search')} placeholder={placeholderOf(role, t)} />
                <Dialog.Close className={s.close} aria-label={t('إغلاق البحث', 'Close search')}><kbd dir="ltr">Esc</kbd><X size={20} aria-hidden="true" /></Dialog.Close>
              </div>
              <Autocomplete.Status className="visually-hidden">
                {firstRead.length ? t('جارٍ التحميل…', 'Loading…') : !words ? '' : total ? countWords('result', total, lang) : t('لا نتائج', 'No results')}
              </Autocomplete.Status>
              <div className={s.scroll}>
                {heldRows ? (
                  <div className={s.group} aria-hidden="true">
                    <p className={s.name}>{t('فتحتها مؤخراً', 'Opened lately')}</p>
                    {Array.from({ length: heldRows }, (_, i) => <div key={i} className={s.row}><span className={s.bone} /></div>)}
                  </div>
                ) : null}
                <Autocomplete.List className={s.list}>
                  {(group) => (
                    <Autocomplete.Group key={group.id} items={group.items} className={s.group}>
                      <Autocomplete.GroupLabel className={s.name}>{group.name}</Autocomplete.GroupLabel>
                      <Autocomplete.Collection>
                        {(item) => <Result key={`${item.kind}-${item.id}`} item={item} onGo={go} imageUrl={imageUrl} />}
                      </Autocomplete.Collection>
                    </Autocomplete.Group>
                  )}
                </Autocomplete.List>
                {words && firstRead.length ? <p className={s.line}>{t('جارٍ البحث في', 'Looking in')} {namesOf(role, firstRead, t)}…</p> : null}
                {words && !total && !firstRead.length && !failed.length ? (
                  <p className={s.nothing}>{t('لا نتائج لـ', 'Nothing found for')} «<bdi>{words}</bdi>»</p>
                ) : null}
                {failed.length ? (
                  <div className={s.line} role="alert">
                    <span>{t('تعذّر البحث في', 'Could not look in')} {namesOf(role, failed, t)}.</span>
                    <Button size="sm" variant="outline" onClick={() => { retry(); input.current.focus(); }}>{t('إعادة المحاولة', 'Try again')}</Button>
                  </div>
                ) : null}
              </div>
            </Autocomplete.Root>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** What the field takes, which is not the same for the three roles. */
function placeholderOf(role, t) {
  if (role === 'admin') return t('رقم طلب، منتج، عميل أو صفحة', 'Order number, product, customer or page');
  if (role === 'online-manager') return t('رقم طلب، عميل، منتج أو صفحة', 'Order number, customer, product or page');
  return t('رقم طلب، منتج أو صفحة', 'Order number, product or page');
}

function Result({ item, onGo, imageUrl }) {
  const Glyph = item.kind === 'page' ? PAGE_GLYPHS[item.page] : GLYPHS[item.kind];
  return (
    <Autocomplete.Item value={item} className={s.row} data-kind={item.kind} data-testid={`quick-result-${item.kind}-${item.id}`} onClick={() => onGo(item)}>
      {item.kind === 'product'
        ? <Thumb size={32} src={item.image && imageUrl(item.image)} glyph={Glyph} />
        : <span className={s.glyph}><Glyph size={18} strokeWidth={1.75} aria-hidden="true" /></span>}
      <span className={s.words}>
        <span className={s.title}><bdi dir={item.code ? 'ltr' : undefined} translate={item.code ? 'no' : undefined}>{item.title}</bdi></span>
        {item.note ? <span className={s.note}><bdi>{item.note}</bdi></span> : null}
        {item.reference ? <span className={s.note}><bdi dir="ltr" translate="no">{item.reference}</bdi></span> : null}
        {item.why ? <span className={s.note}><bdi>{item.why}</bdi></span> : null}
        {item.figure ? <span className={s.note}><bdi>{item.figure}</bdi></span> : null}
      </span>
      {item.end ? <span className={s.end}><bdi>{item.end}</bdi></span> : null}
      <CornerDownLeft size={16} className={s.enter} aria-hidden="true" />
    </Autocomplete.Item>
  );
}
