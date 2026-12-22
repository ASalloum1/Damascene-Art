import { useEffect, useState } from 'react';

const tokenInAddress = () => window.location.hash.slice(1);

/**
 * The token of an emailed link such as /activate#<token>. The part after # never reaches a server
 * log or the Referer header (ADR 0055). Another link opened in this tab changes only that part, and
 * the page does not load again: give the content `key={token}` so that it starts over.
 */
export function useAddressToken() {
  const [token, setToken] = useState(tokenInAddress);
  useEffect(() => {
    const onHashChange = () => setToken(tokenInAddress());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return token;
}
