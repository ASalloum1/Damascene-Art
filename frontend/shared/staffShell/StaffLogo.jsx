import small1 from '../brand/logo-40@1x.png';
import small2 from '../brand/logo-40@2x.png';
import small3 from '../brand/logo-40@3x.png';
import large1 from '../brand/logo-56@1x.png';
import large2 from '../brand/logo-56@2x.png';
import large3 from '../brand/logo-56@3x.png';

const FILES = { 40: [small1, small2, small3], 56: [large1, large2, large3], 84: [large2, large3, large3] };

/** The store's logo on the staff apps' frame, walnut or pearl, with the owner's thin soft white edge. Its name stands beside it. */
export default function StaffLogo({ size = 40, className }) {
  const [one, two, three] = FILES[size];
  return <img src={one} srcSet={`${one} 1x, ${two} 2x, ${three} 3x`} width={size} height={size} alt="" className={className} />;
}
