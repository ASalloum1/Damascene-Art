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

  const refresh = useCallback(async () => {
    const read = ++latest.current;
    try {
      const answer = await fetchAllowance();
      if (latest.current === read) setAllowance(answer);
      return answer;
    } catch (error) {
      console.error('useSceneAllowance.refresh: the allowance could not be read', { status: error?.status });
      if (latest.current === read) setAllowance(null);
      return null;
    }
  }, [fetchAllowance]);

  useEffect(() => {
    refresh();
    return () => { latest.current += 1; };
  }, [refresh]);

  return { allowance, refresh };
}
