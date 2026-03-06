'use client';

import { useEffect, useState, useCallback } from 'react';
import { Satellite } from '@/types';

export default function SatellitesPage() {
  const [satellites, setSatellites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [eolFilter, setEolFilter] = useState(false);
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [total, setTotal] = useState(0);

  const fetchSatellites = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (statusFilter) params.set('status', statusFilter);
    if (eolFilter) params.set('eol', 'true');
    params.set('sort', sortBy);
    params.set('order', sortOrder);
    params.set('limit', '200');

    try {
      const res = await fetch(`/api/satellites?${params}`);
      const json = await res.json();
      if (json.success) {
        setSatellites(json.data || []);
        setTotal(json.total || 0);
      }
    } catch (err) {
      console.error('Failed to fetch satellites:', err);
    }
    setLoading(false);
  }, [search, statusFilter, eolFilter, sortBy, sortOrder]);

  useEffect(() => {
    fetchSatellites();
  }, [fetchSatellites]);

  // Read URL params on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('eol') === 'true') setEolFilter(true);
    if (params.get('status')) setStatusFilter(params.get('status') || '');
  }, []);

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
        <input
          type="text"
          placeholder="Search by name or operator..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none w-64"
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-white"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="inclined">Inclined Orbit</option>
          <option value="decommissioned">Decommissioned</option>
        </select>

        <button
          onClick={() => setEolFilter(!eolFilter)}
          className={`btn ${eolFilter ? 'btn-primary' : 'btn-secondary'}`}
        >
          {eolFilter ? '✓ ' : ''}EOL within 2 years
        </button>

        <div className="ml-auto flex gap-2">
          <a
            href={`/api/export?format=csv&type=satellites${eolFilter ? '&eol=true' : ''}`}
            className="btn btn-secondary"
          >
            📄 CSV
          </a>
          <a
            href={`/api/export?format=excel&type=all${eolFilter ? '&eol=true' : ''}`}
            className="btn btn-secondary"
          >
            📊 Excel
          </a>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="text-center py-12 text-slate-400 animate-crawl">
            Loading satellites...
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
            <table className="data-table">
              <thead>
                <tr>
                  <SortHeader label="Satellite" col="name" current={sortBy} order={sortOrder} onClick={toggleSort} />
                  <SortHeader label="Operator" col="name" current={sortBy} order={sortOrder} onClick={toggleSort} />
                  <SortHeader label="Position" col="position" current={sortBy} order={sortOrder} onClick={toggleSort} />
                  <SortHeader label="Status" col="status" current={sortBy} order={sortOrder} onClick={toggleSort} />
                  <SortHeader label="Launch" col="launch" current={sortBy} order={sortOrder} onClick={toggleSort} />
                  <SortHeader label="Expected EOL" col="eol" current={sortBy} order={sortOrder} onClick={toggleSort} />
                  <SortHeader label="Health" col="health" current={sortBy} order={sortOrder} onClick={toggleSort} />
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

function SortHeader({ label, col, current, order, onClick }: {
  label: string;
  col: string;
  current: string;
  order: 'asc' | 'desc';
  onClick: (col: string) => void;
}) {
  return (
    <th className="cursor-pointer hover:text-white" onClick={() => onClick(col)}>
      {label}
      {current === col && (
        <span className="ml-1">{order === 'asc' ? '↑' : '↓'}</span>
      )}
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
