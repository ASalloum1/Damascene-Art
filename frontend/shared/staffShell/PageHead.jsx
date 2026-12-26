import { createContext, use } from 'react';
import { createPortal } from 'react-dom';
import Hint from '../ui/Hint.jsx';
import s from './PageHead.module.css';

/** The place in the top bar where the open page writes its name and its actions, and the manager's shop. StaffShell gives both. */
export const HeadSlot = createContext({ slot: null, branch: null, title: '' });

/**
 * The head of a staff page: its name once, what it covers beside it, and its actions at the other end. It stands
 * in the top bar, so the page itself starts with its work. Every staff page has one, and only one.
 *
 * The name is the menu's word for the page unless `title` says otherwise. `scope` is a short value (a shop, a
 * number of places). `help` is the explanation, shown when somebody asks for it. The children are the actions.
 */
export default function PageHead({ title, scope, help, children, titleRef }) {
  const { slot, branch, title: pageName } = use(HeadSlot);
  if (!slot) return null;
  return createPortal(
    <>
      <div className={s.title}>
        <h1 className={s.name} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>
          {title ?? pageName}{scope ? <span className={s.scope}><span className={s.dot}> · </span><bdi>{scope}</bdi></span> : null}
        </h1>
        {help ? <Hint>{help}</Hint> : null}
      </div>
      {branch ? <span className={s.branch}><bdi>{branch}</bdi></span> : null}
      {children ? <div className={s.actions}>{children}</div> : null}
    </>,
    slot,
  );
}
