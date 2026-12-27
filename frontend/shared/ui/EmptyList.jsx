import { focusWasLost } from '../focusWasLost.js';
import EmptyState from './EmptyState.jsx';

/**
 * A list without rows tells the truth (#404): «no match» only while a search or a filter is on, with the button that
 * clears it. Otherwise it says what is not there yet, with the button that starts it.
 *
 * @param {boolean} filtered — whether a search or a filter is on
 * @param {string} noMatch — the title while it is
 * @param {() => void} onClear — takes the search and the filters away
 * @param {string} none — the title of a list that has nothing yet
 * @param {string} [hint] — how its first row comes
 * @param {string} [actionLabel] — with onAction, the button that starts it, where this person can
 */
export default function EmptyList({ icon, english, filtered, noMatch, onClear, none, hint, actionLabel, onAction }) {
  if (!filtered) return <div role="status"><EmptyState icon={icon} title={none} description={hint} actionLabel={actionLabel} onAction={onAction} /></div>;
  // The button goes with the message, so the focus moves to the search over the list.
  const clear = () => {
    onClear();
    requestAnimationFrame(() => {
      if (focusWasLost()) document.querySelector('main input[type="search"]')?.focus();
    });
  };
  return <div role="status"><EmptyState icon={icon} title={noMatch} actionLabel={english ? 'Clear search and filters' : 'مسح البحث والتصفية'} onAction={clear} /></div>;
}
