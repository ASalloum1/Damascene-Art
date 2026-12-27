import s from './PageActions.module.css';

/**
 * The open page's own buttons, and the place or date that rules the whole page. They stand at the end of the page's
 * first row, the same on every staff page (the owner, 2026-12-27): in the row of its tabs (`end` of ui/Tabs.jsx),
 * otherwise in the row of its search and filters. The top bar holds none of them. On a phone they take the line under
 * that row and share its width.
 */
export default function PageActions({ children, ref }) {
  return <div className={s.actions} ref={ref}>{children}</div>;
}
