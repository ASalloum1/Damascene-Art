import { useId } from 'react';

// Damascene inlay lattice geometry (from #250 Login B): an eight-point star in each 40 px tile
// joined to neighbouring tiles along the tile edges. Inherits `currentColor`.
const STAR_SQUARE = '10,10 30,10 30,30 10,30';
const STAR_DIAMOND = '20,5.86 34.14,20 20,34.14 5.86,20';
const LINKS = 'M20 0V5.86M34.14 20H40M20 34.14V40M0 20H5.86';
const CORNERS = 'M0 4L4 0M36 0L40 4M40 36L36 40M4 40L0 36';

/** `scale` 1 draws a star every 40 px. */
export function InlayPattern({ className, scale = 1 }) {
  const id = `staff-inlay-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg className={className} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={id} width="40" height="40" patternUnits="userSpaceOnUse" patternTransform={`scale(${scale})`}>
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <polygon points={STAR_SQUARE} />
            <polygon points={STAR_DIAMOND} />
            <path d={LINKS} />
            <path d={CORNERS} />
            <circle cx="20" cy="20" r="3.5" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
