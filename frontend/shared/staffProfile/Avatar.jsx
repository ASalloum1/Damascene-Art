import { useState } from 'react';

/** Somebody's photo, or their initials while there is none or it did not load. It says no name: the name stands beside it. */
export default function Avatar({ url, initials, className, ...rest }) {
  const [broken, setBroken] = useState(null);
  return (
    <b className={className} aria-hidden="true" {...rest}>
      {url && broken !== url ? <img src={url} alt="" onError={() => setBroken(url)} /> : <bdi>{initials}</bdi>}
    </b>
  );
}
