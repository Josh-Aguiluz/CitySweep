// SPDX-License-Identifier: HAU
import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ApiError } from "./api";

/** Message na ipapakita sa user. Kapag walang HTTP status, ibig sabihin hindi umabot sa server. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return "Can't reach the server. Check your internet connection and try again.";
}

/**
 * Pang-load ng data ng isang screen galing sa API.
 * - loading: unang load pa lang (wala pang data na maipapakita)
 * - refreshing: pull to refresh
 * - error: message ng huling nag-fail na load (yung lumang data, naka-display pa rin)
 * Kusang nagre-reload tuwing binabalikan yung screen (hal. pag-switch ng tab).
 */
export function useApiData<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Laging yung pinakabagong fetcher ang gamit, pero hindi nagbabago yung `load` kada render.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  // Kapag may mas bagong load na, hindi na pinapansin yung sagot ng luma.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const id = ++latest.current;
    try {
      const result = await fetcherRef.current();
      if (id !== latest.current) return;
      setData(result);
      setError(null);
    } catch (err) {
      if (id !== latest.current) return;
      setError(errorMessage(err));
    } finally {
      if (id === latest.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  /** Pull to refresh. */
  const refresh = useCallback(() => {
    setRefreshing(true);
    return load();
  }, [load]);

  /** "Try again" button sa error state: ibalik muna sa loading bago mag-load ulit. */
  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    return load();
  }, [load]);

  return { data, setData, error, loading, refreshing, reload: load, refresh, retry };
}
