// The search and start controls from support inbox #230 B (dda614cd).
import { Plus } from 'lucide-react';
import s from './supportInbox/SupportInboxLayout.module.css';

export default function ConversationBar({ search, onSearch, searchLabel, placeholder, onStart, startLabel }) {
  return (
    <div className={s.sidebarTop}>
      <input
        dir="auto"
        type="search"
        className="im-search-input"
        name="conversationSearch"
        autoComplete="off"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder={placeholder}
        aria-label={searchLabel}
      />
      <button
        type="button"
        className={s.newBtn}
        onClick={onStart}
        aria-label={startLabel}
        title={startLabel}
      >
        <Plus size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
