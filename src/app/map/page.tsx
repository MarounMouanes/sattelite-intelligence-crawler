'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';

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
  const [satellites, setSatellites] = useState<any[]>([]);
  const [groundStations, setGroundStations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [optimizing, setOptimizing] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    setLoading(true);
    try {
      // Fetch EOL-filtered satellites
      const satRes = await fetch('/api/satellites?limit=600');
      const satJson = await satRes.json();
      const sats = satJson.data || [];

      // Fetch footprints for these satellites
      // We'll use a simple approach: fetch all footprints
      const satIds = sats.map((s: any) => s.id);

      // For each satellite, enrich with footprint data
      // (In a production app, we'd have a dedicated endpoint for this)
      const enrichedSats = await Promise.all(
        sats.map(async (sat: any) => {
          try {
            // This would be a dedicated API, but for simplicity we fetch inline
            return { ...sat, footprints: [] };
          } catch {
            return { ...sat, footprints: [] };
          }
        })
      );

      setSatellites(enrichedSats);

      // Fetch latest optimization results
      // (Will be empty until user runs the optimizer)
    } catch (err) {
      console.error('Failed to fetch map data:', err);
    }
    setLoading(false);
  }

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

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Footprint Map</h1>
        <p className="text-sm text-slate-400 mt-1">
          Interactive satellite coverage map with ground station optimization
        </p>
      </div>

      {loading ? (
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
            <div className="text-4xl mb-4 animate-spin">🎯</div>
            <p className="text-white font-medium">Running ground station optimization...</p>
            <p className="text-sm text-slate-400 mt-1">Computing optimal coverage locations</p>
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 mt-4 px-2 text-xs text-slate-400">
        <span className="text-slate-500 font-medium">Health:</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-red-500 inline-block" /> Critical (past EOL)</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-orange-500 inline-block" /> Warning</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-amber-400 inline-block" /> Watch</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-green-500 inline-block" /> Healthy</span>
        <span className="ml-4 text-slate-500 font-medium">|</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full border-2 border-white bg-slate-600 inline-block" /> Inclined orbit</span>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
        <div className="card text-center">
          <p className="text-2xl font-bold text-blue-400">{satellites.length}</p>
          <p className="text-xs text-slate-400 mt-1">Satellites on Map</p>
        </div>
        <div className="card text-center">
          <p className="text-2xl font-bold text-amber-400">
            {satellites.filter((s) => s.is_inclined).length}
          </p>
          <p className="text-xs text-slate-400 mt-1">Inclined Orbit</p>
        </div>
        <div className="card text-center">
          <p className="text-2xl font-bold text-red-400">{groundStations.length}</p>
          <p className="text-xs text-slate-400 mt-1">Ground Stations</p>
        </div>
        <div className="card text-center">
          <p className="text-2xl font-bold text-emerald-400">
            {groundStations.length > 0
              ? new Set(groundStations.flatMap((gs) => gs.satellites_visible)).size
              : 0}
          </p>
          <p className="text-xs text-slate-400 mt-1">Satellites Covered</p>
        </div>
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
              📥 Export Results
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
                {groundStations.map((gs, i) => (
                  <tr key={i}>
                    <td>
                      <span className="w-6 h-6 rounded-full bg-red-500 text-white inline-flex items-center justify-center text-xs font-bold">
                        {i + 1}
                      </span>
                    </td>
                    <td className="font-medium text-white">{gs.name}</td>
                    <td className="text-slate-400 font-mono text-xs">
                      {gs.lat.toFixed(2)}°, {gs.lon.toFixed(2)}°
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
