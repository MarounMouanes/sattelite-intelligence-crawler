'use client';

/**
 * Simple SWR-like data cache for client-side fetching.
 * Caches responses in memory so navigating between tabs doesn't refetch.
 * Data stays fresh for `staleTime` ms (default 2 minutes).
 */

import { useState, useEffect, useCallback, useRef } from 'react';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

// Global in-memory cache (persists across component mounts within the same session)
const cache = new Map<string, CacheEntry<any>>();

interface UseCachedFetchOptions {
  /** Time in ms before data is considered stale (default: 2 min) */
  staleTime?: number;
  /** Don't fetch automatically on mount */
  enabled?: boolean;
}

interface UseCachedFetchResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  /** True if data was served from cache */
  fromCache: boolean;
}

export function useCachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: UseCachedFetchOptions = {}
): UseCachedFetchResult<T> {
  const { staleTime = 2 * 60 * 1000, enabled = true } = options;
  const [data, setData] = useState<T | null>(() => {
    const cached = cache.get(key);
    return cached ? cached.data : null;
  });
  const [loading, setLoading] = useState(!cache.has(key));
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(cache.has(key));
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetcherRef.current();
      cache.set(key, { data: result, timestamp: Date.now() });
      setData(result);
      setFromCache(false);
    } catch (err: any) {
      setError(err.message || 'Fetch failed');
    } finally {
      setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    if (!enabled) return;

    const cached = cache.get(key);
    if (cached) {
      setData(cached.data);
      setFromCache(true);

      // If stale, refetch in background
      if (Date.now() - cached.timestamp > staleTime) {
        fetchData();
      } else {
        setLoading(false);
      }
    } else {
      fetchData();
    }
  }, [key, enabled, staleTime, fetchData]);

  return { data, loading, error, refetch: fetchData, fromCache };
}

/** Invalidate a specific cache key */
export function invalidateCache(key: string) {
  cache.delete(key);
}

/** Invalidate all cache entries matching a prefix */
export function invalidateCachePrefix(prefix: string) {
  Array.from(cache.keys()).forEach((key) => {
    if (key.startsWith(prefix)) cache.delete(key);
  });
}

/** Clear the entire cache */
export function clearCache() {
  cache.clear();
}
