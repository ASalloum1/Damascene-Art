import { useLang } from '../lib/lang';
import { Relief } from '../parts/Relief';

export type Shown = { key: number | string; name: string; picture: string | null; wish?: string | null };

/** The products of an order on the wall, all with the same share of their colour. More than four: the fourth place says how many. */
export function Pieces({ of, share, eager = false }: { of: Shown[]; share: number; eager?: boolean }) {
  const { t } = useLang();
  const seen = of.length > 4 ? of.slice(0, 3) : of, more = of.length - seen.length;
  return (
    <div className="mo-pieces" data-count={Math.min(4, of.length)}>
      {seen.map((one) => (
        <Relief key={one.key} src={one.picture} shown={share} eager={eager} className="mo-piece" alt={one.name} words={one.wish || one.name} />
      ))}
      {more > 0 && <p className="mo-more"><strong><bdi dir="ltr">+{more}</bdi></strong><span className="sr">{t('منتجات أخرى', 'more products')}</span></p>}
    </div>
  );
}
