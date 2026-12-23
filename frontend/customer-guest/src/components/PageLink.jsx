import { buildStorefrontUrl } from '../router/storefrontRoutes.js';

/**
 * A link to a page of this site. A plain click opens it in place, without loading the site again;
 * any other click (a new tab, a new window) is left to the browser.
 */
export function PageLink({ page, params, onNavigate, onClick, children, ...props }) {
  return (
    <a
      {...props}
      href={buildStorefrontUrl(page, params)}
      onClick={(event) => {
        onClick?.(event);
        if (!onNavigate || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onNavigate(page, params);
      }}
    >
      {children}
    </a>
  );
}
