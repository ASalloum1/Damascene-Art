import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Link, type To } from 'react-router';
import { countWords } from '@shared/countWords.mjs';
import type { Category } from '../lib/api';
import { useDropDown } from '../lib/dropdown';
import { nameOf, useLang } from '../lib/lang';
import { calm } from '../lib/near';

type Props = {
  categories: Category[]; total: number | undefined; to: (id: number | null) => To;
  /** The category the page shows now, null for all of them. A page that only leads to the shop leaves it out. */
  chosen?: number | null;
  /** What the chosen one is called, also when it is not in the list. */
  name?: string | null;
};

/** The categories in a drop-down list, so their number and the length of their names do not matter. Every line is a real link. */
export function KindMenu({ categories, total, to, chosen, name = null }: Props) {
  const { t, lang } = useLang();
  const { box, open, setOpen } = useDropDown<HTMLElement>();
  const list = useRef<HTMLUListElement>(null);
  const filters = chosen !== undefined;
  const lines = [{ id: null, name: t('الكل', 'All'), count: total }, ...categories.map((one) => ({ id: one.id, name: nameOf(one, lang), count: one.products_count }))];

  useEffect(() => {
    if (!open || !list.current) return;
    const current = list.current.querySelector<HTMLElement>('[aria-current]');
    if (current) list.current.scrollTop = current.offsetTop - list.current.clientHeight / 2;
    list.current.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' });
  }, [open]);

  const keys = (event: KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (!open) { setOpen(true); requestAnimationFrame(() => (list.current?.querySelector<HTMLElement>('[aria-current]') ?? list.current?.querySelector('a'))?.focus()); return; }
    const links = [...list.current!.querySelectorAll('a')], at = links.indexOf(document.activeElement as HTMLAnchorElement), last = links.length - 1;
    links[event.key === 'Home' ? 0 : event.key === 'End' ? last : event.key === 'ArrowDown' ? Math.min(last, at + 1) : Math.max(0, at - 1)].focus();
  };
  const choose = () => { setOpen(false); if (filters) box.current?.querySelector('button')?.focus(); };

  return (
    <nav className="kind-menu" ref={box} aria-label={t('التصنيفات', 'Categories')} onKeyDown={keys}>
      <button className="quiet" aria-expanded={open} aria-controls="kinds" data-chosen={chosen ? true : undefined} onClick={() => setOpen((was) => !was)}>
        {filters ? <span>{t('التصنيف:', 'Category:')} <b>{chosen ? name ?? '…' : t('الكل', 'All')}</b></span> : <span>{t('التصنيفات', 'Categories')}</span>}
        <ChevronDown aria-hidden />
      </button>
      {open && (
        <ul id="kinds" ref={list}>
          {lines.map((one) => (
            <li key={one.id}>
              <Link to={to(one.id)} replace={filters} preventScrollReset={filters} aria-current={filters && chosen === one.id ? 'true' : undefined} onClick={choose}>
                <Check aria-hidden /><span>{one.name}</span>{one.count !== undefined && <small><span aria-hidden="true">{one.count}</span><span className="sr">{countWords('product', one.count, lang)}</span></small>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
