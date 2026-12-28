import { shop } from '../lib/api';
import { useLoad } from '../lib/load';

/** The photos that the two kinds of request are carved from: one product, and one of another category that stands for many. */
export function useKindPictures() {
  const { data } = useLoad('pieces', shop.all);
  const shown = data?.filter((one) => one.images[0]) ?? [], one = shown[0]?.images[0];
  return { one, many: shown.find((piece) => piece.category?.id !== shown[0]?.category?.id)?.images[0] ?? one };
}
