'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useMapData, useInvalidateMapData } from '@/lib/queries';
import {
  RefreshCw,
  Crosshair,
  Satellite,
  TrendingUp,
  Users,
  Radio,
  MapPin,
  Download,
} from 'lucide-react';

// Load map component client-side only (Leaflet needs window)
const FootprintMap = dynamic(() => import('@/components/FootprintMap'), {
  ssr: false,
  loading: () => (
    <div className="h-[600px] rounded-lg bg-slate-800 flex items-center justify-center">
      <p className="text-slate-400 animate-crawl">Loading map...</p>
    </div>
  ),
});

export default function MapPage() {
  const [groundStations, setGroundStations] = useState<any[]>([]);
  const [optimizing, setOptimizing] = useState(false);
  const { data: satellites = [], isLoading, isFetching, refetch } = useMapData();
  const invalidateMapData = useInvalidateMapData();

  async function runOptimizer() {
    setOptimizing(true);
    try {
      const res = await fetch('/api/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolution: 2 }),
      });
      const json = await res.json();

      if (json.success && json.data?.stations) {
        setGroundStations(json.data.stations);
      } else {
        alert(json.error || 'Optimization failed');
      }
    } catch (err: any) {
      alert('Optimization failed: ' + err.message);
    }
    setOptimizing(false);
  }

  const totalCustomers = satellites.reduce((sum: number, s: any) => sum + (s.customer_count || 0), 0);
  const totalFootprints = satellites.reduce((sum: number, s: any) => sum + (s.footprints?.length || 0), 0);
  const satsWithFootprints = satellites.filter((s: any) => (s.footprints?.length || 0) > 0).length;
  const withBounds = satellites.reduce((sum: number, s: any) => sum + (s.footprints?.filter((fp: any) => fp.bounds)?.length || 0), 0);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Footprint Map</h1>
          <p className="text-sm text-slate-400 mt-1">
            Interactive satellite coverage map with ground station optimization
            {isFetching && !isLoading && (
              <span className="ml-2 text-blue-400 text-xs animate-pulse">Refreshing...</span>
            )}
          </p>
        </div>
        {!isLoading && (
          <button
            onClick={() => { invalidateMapData(); refetch(); }}
            disabled={isFetching}
            className={`btn btn-secondary text-xs ${isFetching ? 'opacity-50' : ''}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh Data
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="h-[600px] rounded-lg bg-slate-800 flex items-center justify-center">
          <p className="text-slate-400 animate-crawl">Loading satellite data...</p>
        </div>
      ) : (
        <>
          <link
            rel="stylesheet"
            href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"
          />
          <FootprintMap
            satellites={satellites}
            groundStations={groundStations}
            onOptimize={runOptimizer}
          />
        </>
      )}

      {optimizing && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="card text-center p-8">
            <Crosshair className="w-10 h-10 text-blue-400 mx-auto mb-4 animate-spin" />
            <p className="text-white font-medium">Running ground station optimization...</p>
            <p className="text-sm text-slate-400 mt-1">Computing optimal coverage locations</p>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4 mt-4">
        <StatMini icon={Satellite} value={satellites.length} label="Satellites" color="text-blue-400" />
        <StatMini icon={TrendingUp} value={satellites.filter((s: any) => s.is_inclined).length} label="Inclined Orbit" color="text-amber-400" />
        <StatMini icon={Users} value={totalCustomers} label="Total Customers" color="text-emerald-400" />
        <StatMini icon={Radio} value={totalFootprints} label="Beam Maps" color="text-purple-400" />
        <StatMini icon={Satellite} value={satsWithFootprints} label="With Beams" color="text-cyan-400" />
        <StatMini icon={MapPin} value={withBounds} label="With Bounds" color="text-teal-400" />
        <StatMini icon={Crosshair} value={groundStations.length} label="Ground Stations" color="text-red-400" />
      </div>

      {/* Ground Station Results */}
      {groundStations.length > 0 && (
        <div className="card mt-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-white">
              Optimal Ground Station Locations
            </h2>
            <a
              href="/api/export?format=excel&type=all&eol=true"
              className="btn btn-secondary text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Export Results
            </a>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Location</th>
                  <th>Coordinates</th>
                  <th>Satellites Visible</th>
                  <th>Satellite Names</th>
                </tr>
              </thead>
              <tbody>
                {groundStations.map((gs: any, i: number) => (
                  <tr key={i}>
                    <td>
                      <span className="w-6 h-6 rounded-full bg-red-500 text-white inline-flex items-center justify-center text-xs font-bold">
                        {i + 1}
                      </span>
                    </td>
                    <td className="font-medium text-white">{gs.name}</td>
                    <td className="text-slate-400 font-mono text-xs">
                      {gs.lat.toFixed(2)}, {gs.lon.toFixed(2)}
                    </td>
                    <td className="text-blue-400 font-bold">{gs.satellite_count}</td>
                    <td className="text-slate-400 text-xs max-w-xs truncate">
                      {gs.satellites_visible.join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StatMini({ icon: Icon, value, label, color }: {
  icon: any;
  value: number;
  label: string;
  color: string;
}) {
  return (
    <div className="card text-center">
      <Icon className={`w-4 h-4 ${color} mx-auto mb-1 opacity-60`} />
      <p className={`text-2xl font-bold ${color}`}>{value.toLocaleString()}</p>
      <p className="text-xs text-slate-400 mt-1">{label}</p>
    </div>
  );
}
