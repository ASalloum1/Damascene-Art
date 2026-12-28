import { Plus } from 'lucide-react';
import SearchInput from './ui/SearchInput.jsx';
import Button from './ui/Button.jsx';

/** The head of a list of conversations: its search, and the button that starts one where that is possible. */
export default function ConversationBar({ search, onSearch, searchLabel, placeholder, onStart, startLabel }) {
  return (
    <div className="im-bar">
      <SearchInput name="conversationSearch" label={searchLabel} placeholder={placeholder} value={search} onChange={onSearch} />
      {onStart ? (
        <Button variant="outline" className="im-start" onClick={onStart} aria-label={startLabel} title={startLabel}><Plus size={18} aria-hidden="true" /></Button>
      ) : null}
    </div>
  );
}
