import { buildQrMatrix } from './qrLabelPrototypeUtils.jsx';
import styles from './QrPosLabelsPrototype.module.css';

export default function QrCodeSvg({ value, size = 84, label }) {
  const matrix = buildQrMatrix(value);
  const dim = matrix.length;
  const rects = [];
  for (let r = 0; r < dim; r += 1) {
    for (let c = 0; c < dim; c += 1) {
      if (matrix[r][c]) {
        rects.push(<rect key={`${r}-${c}`} x={c + 1} y={r + 1} width="1" height="1" fill="#1A1F3A" />);
      }
    }
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${dim + 2} ${dim + 2}`}
      role="img"
      aria-label={label || `QR ${value}`}
      className={styles.qrSvg}
    >
      <rect width={dim + 2} height={dim + 2} fill="#FFFFFF" rx="1.2" />
      {rects}
    </svg>
  );
}
