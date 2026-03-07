'use client';

import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';

// ─── Fetcher helpers ────────────────────────────────────────────────

async function fetchJSON<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
  const json = await res.json();
  if (json.success === false) throw new Error(json.error || 'API error');
  return json;
}

// ─── Satellites list ────────────────────────────────────────────────

interface SatelliteListParams {
  search?: string;
  status?: string;
  eol?: boolean;
  sort?: string;
  order?: 'asc' | 'desc';
  limit?: number;
}

export function useSatellites(params: SatelliteListParams = {}) {
  const { search = '', status = '', eol = false, sort = 'name', order = 'asc', limit = 200 } = params;

  const queryParams = new URLSearchParams();
  if (search) queryParams.set('search', search);
  if (status) queryParams.set('status', status);
  if (eol) queryParams.set('eol', 'true');
  queryParams.set('sort', sort);
  queryParams.set('order', order);
  queryParams.set('limit', String(limit));

  const queryKey = ['satellites', { search, status, eol, sort, order, limit }];

  return useQuery({
    queryKey,
    queryFn: () => fetchJSON<{ success: boolean; data: any[]; total: number }>(`/api/satellites?${queryParams}`),
    staleTime: 3 * 60 * 1000,
    // Keep showing previous rows while fetching new data (sort/filter changes)
    placeholderData: keepPreviousData,
  });
}

// ─── Map data (satellites + footprints combined) ────────────────────

export function useMapData() {
  return useQuery({
    queryKey: ['mapData'],
    queryFn: async () => {
      const [satRes, fpRes] = await Promise.all([
        fetchJSON<{ data: any[] }>('/api/satellites?limit=600'),
        fetchJSON<{ data: any[] }>('/api/footprints?limit=5000'),
      ]);

      const sats = satRes.data || [];
      const footprints = fpRes.data || [];

      // Group footprints by satellite_id
      const fpBySat: Record<string, any[]> = {};
      for (const fp of footprints) {
        if (!fpBySat[fp.satellite_id]) fpBySat[fp.satellite_id] = [];
        fpBySat[fp.satellite_id].push(fp);
      }

      // Enrich satellites with footprint data
      const enrichedSats = sats.map((sat: any) => ({
        ...sat,
        footprints: fpBySat[sat.id] || [],
        customer_count: sat.customers?.[0]?.count ?? 0,
        footprint_count: sat.footprints?.[0]?.count ?? 0,
      }));

      return enrichedSats;
    },
    staleTime: 5 * 60 * 1000, // Map data is expensive, keep fresh longer
  });
}

// ─── Analytics ──────────────────────────────────────────────────────

export interface AnalyticsData {
  eolTimeline: { year: string; total: number; inclined: number; isPast: boolean }[];
  topOperators: { name: string; total: number; inclined: number; customers: number }[];
  healthDistribution: { critical: number; warning: number; watch: number; healthy: number };
  coverage: {
    totalSatellites: number;
    withCustomers: number;
    withFootprints: number;
    totalCustomers: number;
    totalFootprints: number;
  };
}

export function useAnalytics() {
  return useQuery({
    queryKey: ['analytics'],
    queryFn: async () => {
      const json = await fetchJSON<{ success: boolean; data: AnalyticsData }>('/api/analytics');
      return json.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

// ─── Cache invalidation helpers ─────────────────────────────────────

export function useInvalidateAll() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}

export function useInvalidateMapData() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['mapData'] });
}

export function useInvalidateSatellites() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['satellites'] });
}
