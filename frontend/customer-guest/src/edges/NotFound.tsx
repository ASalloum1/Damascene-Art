import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Help } from '../parts/Help';
import { Place } from './Place';
import { useMissing } from './useMissing';

/** An address that leads nowhere, and a product or a category that is not there (any more). */
export function NotFound({ what }: { what?: 'page' | 'product' | 'category' }) {
  const { t } = useLang(), { words, title, line } = useMissing(what);
  return (
    <div className="easy">
      <Place title={title}>
        <p>{line}</p>
        <Link className="solid" to="/shop">{words.shop}</Link>
        <p className="eg-ways"><Link className="link" to="/search">{t('ابحث عن منتج', 'Search for a product')}</Link> <Link className="link" to="/">{words.home}</Link></p>
      </Place>
      <Help>{t('لا تجد ما تبحث عنه؟ اسألنا.', 'You cannot find what you are looking for? Ask us.')}</Help>
    </div>
  );
}
