import { useLang } from '../lib/lang';
import { surfaceStyle, useSurface } from '../lib/surface';
import { Pieces, type Shown } from '../my-orders/Pieces';
import { Relief } from '../parts/Relief';
import type { Ordering } from '../requests/useCustomOrder';
import { useKindPictures } from './kindPictures';
import { useAddress } from '../lib/file';
import '../styles/my-orders.css';

/** Beside the form on a laptop, from step to step: the carving of the chosen kind, until the customer chooses a product or adds a photo. */
export function Beside({ order: { products, form, wholesale } }: { order: Ordering }) {
  const { t } = useLang();
  const { one, many } = useKindPictures(), photo = useAddress(form.photo), kind = wholesale ? many : one;
  const chosen: Shown[] = products.all.flatMap((line) => (line.product?.images[0] ? [{ key: line.id, name: line.name ?? '', picture: line.product.images[0] }] : []));
  if (photo) chosen.push({ key: photo, name: t('الصورة التي أضفتها', 'The picture you added'), picture: photo });
  return (
    <div className="wr-beside ground" style={surfaceStyle(useSurface(chosen[0]?.picture ?? kind))} aria-hidden="true">
      {chosen.length > 0 ? <Pieces of={chosen} share={0} /> : wholesale ? <span className="wr-kind-many">{many && Array.from({ length: 9 }, (_, i) => <Relief key={i} src={many} />)}</span> : one && <Relief src={one} />}
    </div>
  );
}
