// The search and start controls from support inbox #230 B (dda614cd).
import { Plus } from 'lucide-react';
import s from './supportInbox/SupportInboxLayout.module.css';
import SearchInput from './ui/SearchInput.jsx';

export default function ConversationBar({ search, onSearch, searchLabel, placeholder, onStart, startLabel }) {
  return (
    <div className={s.sidebarTop}>
      <SearchInput name="conversationSearch" label={searchLabel} placeholder={placeholder} value={search} onChange={onSearch} />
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
