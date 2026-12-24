import { useState } from 'react';
import LoadFailure from './LoadFailure.jsx';
import { apiErrorMessage } from './apiErrorMessages.mjs';

/** The load-failure card of a product screen: the reason in the page's language, busy until the retry answers. */
export default function ProductLoadFailure({ title, error, onRetry, english, inPanel = false, compact = false }) {
  const [retried, setRetried] = useState(null);
  return (
    <LoadFailure
      title={title}
      cause={error ? apiErrorMessage(error, { lang: english ? 'en' : 'ar' }) : undefined}
      retrying={Boolean(error) && retried === error}
      onRetry={() => { setRetried(error); onRetry(); }}
      inPanel={inPanel}
      compact={compact}
    />
  );
}
