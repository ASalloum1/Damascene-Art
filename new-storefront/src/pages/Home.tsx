import { shop } from '../lib/api';
import { useLoad } from '../lib/load';
import { Hero } from '../mirror/Hero';
import { Clutch } from '../pieces/Clutch';

export function Home() {
  const { data: pieces } = useLoad('pieces', shop.all);
  const clutch = pieces?.find((piece) => piece.id === 4);
  return (
    <>
      <Hero />
      {clutch && <Clutch piece={clutch} />}
    </>
  );
}
