import { useAddress } from '../lib/file';
import { useLang } from '../lib/lang';
import { surfaceStyle, useSurface } from '../lib/surface';
import { Pieces, type Shown } from '../my-orders/Pieces';
import { Relief } from '../parts/Relief';
import type { Ordering } from '../requests/useCustomOrder';
import { useKindPictures } from './kindPictures';
import { Drawn } from './WishPicture';
import '../styles/my-orders.css';

/** Beside the form on a laptop, from step to step: the carving of the chosen kind, until the customer chooses a product or adds a photo. A picture of the product as they wish it takes the place of its carving. */
export function Beside({ order: { products, form, wholesale, attached, pictureComing } }: { order: Ordering }) {
  const { t } = useLang();
  const { one, many } = useKindPictures(), photo = useAddress(form.photo), kind = wholesale ? many : one;
  const chosen: Shown[] = products.all.flatMap((line) => (line.product?.images[0] ? [{ key: line.id, name: line.name ?? '', picture: line.product.images[0] }] : []));
  if (photo) chosen.push({ key: photo, name: t('الصورة التي أضفتها', 'The picture you added'), picture: photo });
  const surface = surfaceStyle(useSurface(chosen[0]?.picture ?? kind)), alone = products.all.length === 1 && chosen.length > 0, drawn = alone && !pictureComing ? attached : null, single = alone && (pictureComing || drawn || chosen.length === 1);
  return (
    <div className="wr-beside ground" style={surface} aria-hidden={drawn ? undefined : true}>
      {drawn && <Drawn key={drawn.address} className="wr-drawn" address={drawn.address} name={chosen[0].name} />}
      {single ? <Relief className={pictureComing ? 'relief-coming' : ''} src={chosen[0].picture} words={chosen[0].name} /> : chosen.length > 0 ? <Pieces of={chosen} share={0} /> : wholesale ? <span className="wr-kind-many">{many && Array.from({ length: 9 }, (_, i) => <Relief key={i} src={many} />)}</span> : one && <Relief src={one} />}
    </div>
  );
}
