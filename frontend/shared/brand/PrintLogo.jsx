import { BANDS, CENTRE, PETAL_LINES, PETALS, PRINT_LOGO_SIZE } from './printLogo.mjs';

const COLOUR = { band: 'rgb(92, 50, 24)', petal: 'rgb(205, 186, 158)' };
const BLACK = { band: 'rgb(0, 0, 0)', petal: 'rgb(255, 255, 255)' };

/**
 * The logo on paper. `black` is for a thermal roll, which has one colour. A PDF passes react-pdf's own Svg and Path.
 */
export default function PrintLogo({ Svg = 'svg', Path = 'path', black = false, ...props }) {
  const { band, petal } = black ? BLACK : COLOUR;
  return (
    <Svg viewBox={`0 0 ${PRINT_LOGO_SIZE} ${PRINT_LOGO_SIZE}`} {...props}>
      {BANDS.map((d) => <Path key={d} d={d} fill={band} />)}
      {PETALS.map((d) => <Path key={d} d={d} fill={petal} />)}
      {PETAL_LINES.map((d) => <Path key={d} d={d} fill="none" stroke={band} strokeWidth={2.5} />)}
      <Path d={CENTRE} fill={band} />
    </Svg>
  );
}
