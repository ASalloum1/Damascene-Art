import { buildRouteUrl } from '../staffRouter.mjs';
import { previewUrl } from './routes.mjs';

export default function PageLink({ page, slug = page, navigate, children, ...props }) {
  const href = previewUrl(buildRouteUrl(import.meta.env.BASE_URL, slug));
  function follow(event) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(page);
  }
  return <a {...props} href={href} onClick={follow}>{children}</a>;
}
