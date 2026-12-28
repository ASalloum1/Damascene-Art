import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * How many paid pictures the staff member has left. `refresh` reads it again after each try, a failed one too.
 * A read that fails leaves `null`: the page then says only that a picture costs, and the server still counts.
 *
 * @param fetchAllowance from the app's `sceneMarketingApi.js`; it must not change between renders
 */
export default function useSceneAllowance(fetchAllowance) {
  const [allowance, setAllowance] = useState(null);
  const latest = useRef(0);

  const refresh = useCallback(() => {
    const read = ++latest.current;
    const keep = (answer) => {
      if (latest.current === read) setAllowance(answer);
      return answer;
    };
    return fetchAllowance().then(keep, (error) => {
      console.error('useSceneAllowance.refresh: the allowance could not be read', { status: error?.status });
      return keep(null);
    });
  }, [fetchAllowance]);

  useEffect(() => {
    refresh();
    return () => { latest.current += 1; };
  }, [refresh]);

  return { allowance, refresh };
}
