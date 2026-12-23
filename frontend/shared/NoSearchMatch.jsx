import { SearchX } from 'lucide-react';

/** A message list whose search found nothing. The list may well have rows, so it never says "none yet". */
export default function NoSearchMatch({ children }) {
  return (
    <div className="im-empty-box" role="status">
      <SearchX size={28} aria-hidden="true" />
      <p className="im-empty-title">{children}</p>
    </div>
  );
}
