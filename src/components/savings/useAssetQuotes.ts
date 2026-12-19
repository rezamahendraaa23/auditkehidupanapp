import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { getQuotes, refreshQuote, subscribeQuotes, type AssetQuote } from '../../engine/assets';

/**
 * Live prices for the given keys ("GOLD", "STOCK:BBCA"). Cached prices show at once; stale
 * ones are fetched again on mount. `refresh` fetches all of them now.
 */
export function useAssetQuotes(keys: string[]): {
  quotes: Record<string, AssetQuote | undefined>;
  loading: boolean;
  /** Some price could not be fetched and none is cached */
  failed: boolean;
  refresh: () => void;
} {
  const all = useSyncExternalStore(subscribeQuotes, getQuotes, getQuotes);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const joined = keys.join('|');

  const run = useCallback(
    (force: boolean) => {
      const list = joined ? joined.split('|') : [];
      if (list.length === 0) return;
      setLoading(true);
      Promise.all(list.map((k) => refreshQuote(k, force)))
        .then((res) => setFailed(res.some((q) => !q)))
        .finally(() => setLoading(false));
    },
    [joined]
  );

  useEffect(() => run(false), [run]);

  const quotes: Record<string, AssetQuote | undefined> = {};
  for (const k of keys) quotes[k] = all[k];
  return { quotes, loading, failed, refresh: () => run(true) };
}
