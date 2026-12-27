import { createContext, use } from 'react';
import { createPortal } from 'react-dom';
import Hint from '../ui/Hint.jsx';
import s from './PageHead.module.css';

/** The place in the top bar where the open page writes its name. StaffShell gives it, with the menu's word for the page. */
export const HeadSlot = createContext({ slot: null, title: '' });

/**
 * The name of a staff page, once, in the top bar. The bar holds nothing else of the page (the owner, 2026-12-27): its
 * buttons, its place and its date stand in the page, in a `PageActions` (ui/PageActions.jsx). Every staff page has a
 * head, and only one.
 *
 * The name is the menu's word for the page unless `title` says otherwise. `help` is the explanation, shown when
 * somebody asks for it.
 */
export default function PageHead({ title, help, titleRef }) {
  const { slot, title: pageName } = use(HeadSlot);
  if (!slot) return null;
  return createPortal(
    <div className={s.title}>
      <h1 className={s.name} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>
        {title ?? pageName}
      </h1>
      {help ? <Hint>{help}</Hint> : null}
    </div>,
    slot,
  );
}
