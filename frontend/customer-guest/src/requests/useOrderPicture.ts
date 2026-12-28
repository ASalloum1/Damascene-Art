import { useEffect, useEffectEvent } from 'react';
import { useLang } from '../lib/lang';
import { letGo, make, useAllowance, usePicture } from '../picture/making';
import type { Made } from '../picture/types';
import { leftToday, PICTURE, pictureError } from '../picture/words';
import { fullText, lengthOf, MOST } from '../room/scenes';
import type { RequestLine, RequestTrouble } from './lines';
import { pictureFile } from './scene';

/** Names the picture of the open order among all that are being made (picture/making.ts). */
const BY = 'order';

/** For the field with the wish of the only product, for what stands beside the form, and for the photo of the request. */
export type PictureAsking = {
  /** The product's own photo, which the picture is made from. */
  photo: string;
  /** False when nothing is asked for: something is missing, or it is not possible now. */
  ask: () => boolean;
  /** When the picture was asked for, while it is made. */
  since: number | null;
  made: Made | null;
  /** Why none can be asked for now, and how many are left today. */
  blocked: string | null; left: string | null;
  /** It will take the place of a photo that the customer has added. */
  replaces: boolean;
  /** Why no picture came. */
  trouble: string | null;
};

/** A picture of the product of a custom order as the customer wishes it. `custom`: that request is the open one. `picture` is kept with the request, and `attached` says that its file is the photo of the request already. */
export function useOrderPicture({ custom, lines, picture, attached, step, take, attach, refuse }: {
  custom: boolean; lines: RequestLine[]; picture: Made | null; attached: boolean; step: number;
  take: (picture: Made) => void; attach: (picture: Made, file: File) => void; refuse: (line: string, trouble: RequestTrouble) => void;
}): { asking: PictureAsking | null; coming: boolean; done: () => void } {
  const { lang } = useLang();
  // A picture shows one product of the shop. Several, or one that the customer only describes, have none.
  const [line] = lines, product = custom && lines.length === 1 && line.choice === 'product' ? line.product : null, photo = product?.images[0];
  const { going, elsewhere, made, failed } = usePicture(BY), { left, full } = useAllowance(Boolean(photo) && step === 1 && !going);
  const coming = custom && going !== null && lines.some((one) => one.product?.id === going.product);

  const arrived = useEffectEvent((one: Made) => { if (lines.some((line) => line.product?.id === one.product)) take(one); letGo(BY); });
  useEffect(() => { if (made) arrived(made); }, [made]);

  // The request carries the picture as a file. One that did not arrive is asked for again on the next step, and at last when the request is sent.
  const bring = useEffectEvent((file: File) => { if (picture) attach(picture, file); });
  const address = picture && !attached ? picture.address : null;
  useEffect(() => {
    if (!address) return;
    const leaving = new AbortController();
    pictureFile(address, leaving.signal, 'picture').then((file) => { if (file && !leaving.signal.aborted) bring(file); }, (error: unknown) => { if (!leaving.signal.aborted) console.error('useOrderPicture: the picture did not arrive', error); });
    return () => leaving.abort();
  }, [address, step]);

  const blocked = elsewhere || (going && going.product !== product?.id) ? PICTURE[lang].elsewhere : full ? fullText(full, lang) : null;
  const ask = () => {
    if (!product || going || blocked) return false;
    const wish = line.description.trim(), wrong = !wish ? (product.lettering === 'none' ? 'pictureChangeMissing' : 'pictureWishMissing') : lengthOf(wish) > MOST ? 'pictureWishTooLong' : null;
    if (wrong) refuse(line.key, wrong);
    else void make(BY, { product: product.id, asked: { text: '', hand: null, craft: null, wish } });
    return !wrong;
  };
  return {
    asking: photo ? { photo, ask, since: coming ? going.since : null, made: picture, blocked, left: left ? leftToday(left, lang) : null, replaces: attached && !picture, trouble: failed && pictureError(failed, lang) } : null,
    coming, done: () => letGo(BY),
  };
}
