import { nameOf, useLang } from '../lib/lang';
import { LocalPhoto } from '../requests/PhotoField';
import type { Source } from './scenes';

/** The chosen photo, from the customer's device or from the shop. */
export function Photo({ source, alt = '' }: { source: Source; alt?: string }) {
  const { lang } = useLang();
  if ('file' in source) return <LocalPhoto file={source.file} alt={alt} />;
  const [address] = source.piece.images;
  return address ? <img src={address} alt={alt && nameOf(source.piece, lang)} /> : null;
}
