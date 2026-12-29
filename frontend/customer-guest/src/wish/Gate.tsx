import { useRef } from 'react';
import { useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { choosesProduct } from '../lib/places';
import { useTitle } from '../lib/title';
import { Help } from '../parts/Help';
import { Private } from '../parts/Private';
import { REQUEST_COPY } from '../requests/words/request';
import '../styles/wish.css';
import { Kinds } from './Kinds';

/** A guest sees what can be asked for and what will be asked, before signing in. */
function Guest() {
  const { lang } = useLang();
  const { search } = useLocation(), title = useRef<HTMLHeadingElement>(null);
  useTitle(REQUEST_COPY[lang].customTitle);
  const asked = new URLSearchParams(search).has('product') || choosesProduct(search);
  return <div className="easy"><div className="wr"><Kinds title={title} back={(kind) => `/custom-order${kind === 'custom' && asked ? search : `?type=${kind}`}`} /></div><Help /></div>;
}
export const Gate = () => <Private guest={<Guest />} />;
