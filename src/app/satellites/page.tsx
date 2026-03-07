'use client';

import { useState, useEffect } from 'react';
import { useSatellites } from '@/lib/queries';
import {
  Search,
  Filter,
  ChevronUp,
  ChevronDown,
  AlertTriangle,
  Check,
  FileText,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';

export default function SatellitesPage() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [eolFilter, setEolFilter] = useState(false);
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Debounce search to avoid rapid refetches
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Read URL params on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('eol') === 'true') setEolFilter(true);
    if (params.get('status')) setStatusFilter(params.get('status') || '');
  }, []);

  const { data, isLoading, isFetching, isPlaceholderData } = useSatellites({
    search: debouncedSearch,
    status: statusFilter,
    eol: eolFilter,
    sort: sortBy,
    order: sortOrder,
  });

  const satellites = data?.data || [];
  const total = data?.total || 0;

  // Refetching = we have old data showing but new data is loading
  const isRefetching = isFetching && !isLoading;

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(col);
      setSortOrder('asc');
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Satellites</h1>
        <p className="text-sm text-slate-400 mt-1">
          {total} satellites tracked
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search by name or operator..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-lg border border-slate-600 bg-slate-800 pl-9 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none w-64"
          />
        </div>

        <div className="relative">
          <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-600 bg-slate-800 pl-8 pr-3 py-2 text-sm text-white appearance-none"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="inclined">Inclined Orbit</option>
            <option value="decommissioned">Decommissioned</option>
          </select>
        </div>

        <button
          onClick={() => setEolFilter(!eolFilter)}
          className={`btn ${eolFilter ? 'btn-primary' : 'btn-secondary'}`}
        >
          {eolFilter ? <Check className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
          EOL within 2 years
        </button>

        <div className="ml-auto flex gap-2">
          <a
            href={`/api/export?format=csv&type=satellites${eolFilter ? '&eol=true' : ''}`}
            className="btn btn-secondary"
          >
            <FileText className="w-4 h-4" />
            CSV
          </a>
          <a
            href={`/api/export?format=excel&type=all${eolFilter ? '&eol=true' : ''}`}
            className="btn btn-secondary"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Excel
          </a>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden relative">
        {/* Refetch indicator bar — thin blue line at top of table */}
        {isRefetching && (
          <div className="absolute top-0 left-0 right-0 z-10">
            <div className="h-0.5 bg-blue-500/30 overflow-hidden">
              <div className="h-full w-1/3 bg-blue-500 animate-slide-right rounded-full" />
            </div>
          </div>
        )}

        {isLoading ? (
          /* Skeleton loading — initial load only */
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Satellite</th>
                  <th>Operator</th>
                  <th>Position</th>
                  <th>Status</th>
                  <th>Launch</th>
                  <th>Expected EOL</th>
                  <th>Health</th>
                  <th>Bands</th>
                  <th>Customers</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 15 }).map((_, i) => (
                  <tr key={i}>
                    <td><div className="h-4 w-32 bg-slate-700/60 rounded animate-pulse" /></td>
                    <td><div className="h-4 w-12 bg-slate-700/40 rounded animate-pulse" /></td>
                    <td><div className="h-4 w-16 bg-slate-700/40 rounded animate-pulse" /></td>
                    <td><div className="h-5 w-16 bg-slate-700/40 rounded-full animate-pulse" /></td>
                    <td><div className="h-4 w-20 bg-slate-700/40 rounded animate-pulse" /></td>
                    <td><div className="h-4 w-20 bg-slate-700/40 rounded animate-pulse" /></td>
                    <td><div className="h-4 w-8 bg-slate-700/40 rounded animate-pulse" /></td>
                    <td><div className="h-4 w-16 bg-slate-700/40 rounded animate-pulse" /></td>
                    <td><div className="h-4 w-6 bg-slate-700/40 rounded animate-pulse" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : satellites.length === 0 ? (
          <div className="text-center py-12 text-slate-500">
            <p className="text-lg mb-2">No satellites found</p>
            <p className="text-sm">
              {search || statusFilter || eolFilter
                ? 'Try adjusting your filters'
                : 'Run the crawler first to populate data'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={`data-table transition-opacity duration-150 ${isPlaceholderData ? 'opacity-70' : 'opacity-100'}`}>
              <thead>
                <tr>
                  <SortHeader label="Satellite" col="name" current={sortBy} order={sortOrder} onClick={toggleSort} loading={isRefetching} />
                  <SortHeader label="Operator" col="name" current={sortBy} order={sortOrder} onClick={toggleSort} loading={isRefetching} />
                  <SortHeader label="Position" col="position" current={sortBy} order={sortOrder} onClick={toggleSort} loading={isRefetching} />
                  <SortHeader label="Status" col="status" current={sortBy} order={sortOrder} onClick={toggleSort} loading={isRefetching} />
                  <SortHeader label="Launch" col="launch" current={sortBy} order={sortOrder} onClick={toggleSort} loading={isRefetching} />
                  <SortHeader label="Expected EOL" col="eol" current={sortBy} order={sortOrder} onClick={toggleSort} loading={isRefetching} />
                  <SortHeader label="Health" col="health" current={sortBy} order={sortOrder} onClick={toggleSort} loading={isRefetching} />
                  <th>Bands</th>
                  <th>Customers</th>
                </tr>
              </thead>
              <tbody>
                {satellites.map((sat: any) => (
                  <tr key={sat.id} className="cursor-pointer" onClick={() => window.location.href = `/satellites/${sat.id}`}>
                    <td className="font-medium text-blue-400">{sat.name}</td>
                    <td className="text-slate-400">{sat.operator || '—'}</td>
                    <td className="text-slate-300 font-mono text-xs">{sat.orbital_position_text || '—'}</td>
                    <td>
                      <StatusBadge status={sat.status} isInclined={sat.is_inclined} />
                    </td>
                    <td className="text-slate-400 text-xs">{sat.launch_date || '—'}</td>
                    <td className="text-slate-300 text-xs">{sat.expected_eol || '—'}</td>
                    <td>
                      <HealthScore score={sat.health_score} />
                    </td>
                    <td className="text-slate-400 text-xs">{(sat.bands || []).join(', ') || '—'}</td>
                    <td className="text-slate-400">{sat.customers?.[0]?.count || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function SortHeader({ label, col, current, order, onClick, loading }: {
  label: string;
  col: string;
  current: string;
  order: 'asc' | 'desc';
  onClick: (col: string) => void;
  loading?: boolean;
}) {
  const isActive = current === col;
  return (
    <th className="cursor-pointer hover:text-white select-none" onClick={() => onClick(col)}>
      <span className="inline-flex items-center gap-1">
        {label}
        {isActive && (
          loading
            ? <Loader2 className="w-3 h-3 animate-spin text-blue-400" />
            : order === 'asc'
              ? <ChevronUp className="w-3 h-3" />
              : <ChevronDown className="w-3 h-3" />
        )}
      </span>
    </th>
  );
}

function StatusBadge({ status, isInclined }: { status: string; isInclined: boolean }) {
  if (isInclined || status === 'inclined') {
    return <span className="badge badge-inclined">Inclined</span>;
  }
  if (status === 'decommissioned' || status === 'graveyard') {
    return <span className="badge badge-decommissioned">{status}</span>;
  }
  return <span className="badge badge-active">Active</span>;
}

function HealthScore({ score }: { score: number | null }) {
  if (score === null || score === undefined) return <span className="text-slate-500">—</span>;
  const color = score >= 70 ? 'text-emerald-400' : score >= 40 ? 'text-amber-400' : 'text-red-400';
  return <span className={`font-mono font-bold ${color}`}>{score}</span>;
}
