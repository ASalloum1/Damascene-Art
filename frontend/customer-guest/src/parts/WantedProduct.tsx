import { shop } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { photoProps } from '../lib/picture';
import { useWayBack } from '../lib/places';
import '../styles/wanted.css';

/** On the way into an account: the product that a guest pressed "add to cart" for, and why the shop asks to sign in now. Nothing for anybody else. */
export function WantedProduct({ joining = false }: { joining?: boolean }) {
  const { t, lang } = useLang(), { add } = useWayBack();
  const { data } = useLoad(add ? 'pieces' : null, shop.all), piece = data?.find((one) => one.id === add?.product);
  if (!add) return null;
  return (
    <div className="wanted">
      {piece?.images[0] && <img {...photoProps(piece.images[0], '88px')} alt="" width={88} height={110} />}
      <p><strong>{joining ? t('أنشئ حساباً لنضيف هذا المنتج إلى سلتك', 'Create an account and we add this product to your cart') : t('سجّل الدخول لنضيف هذا المنتج إلى سلتك', 'Sign in and we add this product to your cart')}</strong>{piece && <bdi>{nameOf(piece, lang)}</bdi>}</p>
    </div>
  );
}
