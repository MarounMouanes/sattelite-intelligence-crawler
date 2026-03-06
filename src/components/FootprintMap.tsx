'use client';

import { useEffect, useState, useRef } from 'react';
import { Satellite, Footprint, GroundStation } from '@/types';

// Leaflet is loaded dynamically (client-side only)
let L: any = null;

interface MapProps {
  satellites: (Satellite & { footprints?: Footprint[] })[];
  groundStations?: GroundStation[];
  onOptimize?: () => void;
}

export default function FootprintMap({ satellites, groundStations, onOptimize }: MapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const [loaded, setLoaded] = useState(false);
  const [selectedBand, setSelectedBand] = useState<string>('all');
  const [showStations, setShowStations] = useState(true);
  const layersRef = useRef<any[]>([]);

  // Dynamically import Leaflet (SSR-safe)
  useEffect(() => {
    import('leaflet').then((leaflet) => {
      L = leaflet.default;

      // Fix Leaflet default icon paths
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
        iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
      });

      setLoaded(true);
    });
  }, []);

  // Initialize map
  useEffect(() => {
    if (!loaded || !mapRef.current || mapInstance.current) return;

    mapInstance.current = L.map(mapRef.current, {
      center: [20, 30],
      zoom: 3,
      minZoom: 2,
      maxZoom: 10,
      worldCopyJump: true,
    });

    // Dark tile layer
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(mapInstance.current);

    return () => {
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
  }, [loaded]);

  // Update layers when data changes
  useEffect(() => {
    if (!mapInstance.current || !L) return;

    // Clear existing layers
    layersRef.current.forEach((layer) => {
      mapInstance.current.removeLayer(layer);
    });
    layersRef.current = [];

    // Color-code footprint overlays by band
    const bandColors: Record<string, string> = {
      C: '#3b82f6',   // blue
      Ku: '#f59e0b',  // amber
      Ka: '#8b5cf6',  // purple
    };

    // Health-based color for satellite markers
    function getHealthColor(score: number): string {
      if (score <= 25) return '#ef4444';   // red — critical
      if (score <= 50) return '#f97316';   // orange — warning
      if (score <= 75) return '#f59e0b';   // amber — watch
      return '#22c55e';                     // green — healthy
    }

    function getHealthLabel(score: number): string {
      if (score <= 25) return 'Critical';
      if (score <= 50) return 'Warning';
      if (score <= 75) return 'Watch';
      return 'Healthy';
    }

    satellites.forEach((sat) => {
      const footprints = sat.footprints || [];
      const healthColor = getHealthColor(sat.health_score || 50);

      footprints.forEach((fp) => {
        // Filter by band
        if (selectedBand !== 'all' && fp.band !== selectedBand) return;
        const fpColor = bandColors[fp.band] || '#3b82f6';

        if (fp.bounds) {
          // Draw coverage rectangle
          const bounds = [
            [fp.bounds.south, fp.bounds.west],
            [fp.bounds.north, fp.bounds.east],
          ];

          const rect = L.rectangle(bounds, {
            color: fpColor,
            weight: 1,
            fillColor: fpColor,
            fillOpacity: 0.15,
            dashArray: '4 4',
          }).addTo(mapInstance.current);

          rect.bindPopup(`
            <div style="color: #f1f5f9;">
              <strong>${sat.name}</strong><br/>
              <span style="color: #94a3b8;">Band: ${fp.band}</span><br/>
              <span style="color: #94a3b8;">Beam: ${fp.beam_name || 'N/A'}</span>
            </div>
          `);

          layersRef.current.push(rect);
        }

        if (fp.image_url && fp.bounds) {
          // Overlay footprint image
          const imageBounds: [[number, number], [number, number]] = [
            [fp.bounds.south, fp.bounds.west],
            [fp.bounds.north, fp.bounds.east],
          ];

          const overlay = L.imageOverlay(fp.image_url, imageBounds, {
            opacity: 0.5,
            interactive: true,
          }).addTo(mapInstance.current);

          layersRef.current.push(overlay);
        }
      });

      // Add satellite position marker (on the equator at orbital position)
      if (sat.orbital_position) {
        const isInclined = sat.is_inclined || sat.status === 'inclined';

        const marker = L.circleMarker([0, sat.orbital_position], {
          radius: isInclined ? 7 : 5,
          color: isInclined ? '#ffffff' : healthColor,
          fillColor: healthColor,
          fillOpacity: 0.85,
          weight: isInclined ? 2 : 1.5,
        }).addTo(mapInstance.current);

        // Hover tooltip (lightweight, follows mouse)
        marker.bindTooltip(`${sat.name} — ${sat.orbital_position_text || ''}`, {
          direction: 'top',
          offset: [0, -8],
          className: 'sat-tooltip',
        });

        // Click popup (detailed info)
        marker.bindPopup(`
          <div style="color: #f1f5f9; min-width: 180px;">
            <strong style="font-size: 13px;">${sat.name}</strong>
            <span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:4px;font-size:10px;background:${healthColor};color:#fff;">${getHealthLabel(sat.health_score || 50)}</span>
            <hr style="border-color:#334155;margin:6px 0;"/>
            <div style="font-size:11px;line-height:1.6;color:#94a3b8;">
              <b style="color:#cbd5e1;">Position:</b> ${sat.orbital_position_text}<br/>
              <b style="color:#cbd5e1;">Operator:</b> ${sat.operator || '—'}<br/>
              <b style="color:#cbd5e1;">Status:</b> ${isInclined ? '⚠️ Inclined' : sat.status}<br/>
              <b style="color:#cbd5e1;">Launch:</b> ${sat.launch_date || '—'}<br/>
              <b style="color:#cbd5e1;">Expected EOL:</b> <span style="color:${(sat.health_score || 50) <= 25 ? '#ef4444' : '#94a3b8'}">${sat.expected_eol || 'Unknown'}</span><br/>
              <b style="color:#cbd5e1;">Health:</b> ${sat.health_score ?? '—'}/100
            </div>
          </div>
        `);

        layersRef.current.push(marker);
      }
    });

    // Add ground station markers
    if (showStations && groundStations) {
      groundStations.forEach((gs, i) => {
        const marker = L.marker([gs.lat, gs.lon], {
          icon: L.divIcon({
            className: 'ground-station-marker',
            html: `<div style="
              background: #ef4444;
              color: white;
              border-radius: 50%;
              width: 28px;
              height: 28px;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 12px;
              font-weight: bold;
              border: 2px solid white;
              box-shadow: 0 2px 8px rgba(0,0,0,0.5);
            ">${i + 1}</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          }),
        }).addTo(mapInstance.current);

        marker.bindPopup(`
          <div style="color: #f1f5f9;">
            <strong>${gs.name}</strong><br/>
            <span style="color: #94a3b8;">Lat: ${gs.lat.toFixed(2)}°, Lon: ${gs.lon.toFixed(2)}°</span><br/>
            <span style="color: #94a3b8;">Satellites: ${gs.satellite_count}</span><br/>
            <div style="margin-top: 4px; font-size: 11px; color: #64748b;">
              ${gs.satellites_visible.slice(0, 5).join(', ')}
              ${gs.satellites_visible.length > 5 ? ` +${gs.satellites_visible.length - 5} more` : ''}
            </div>
          </div>
        `);

        layersRef.current.push(marker);
      });
    }
  }, [satellites, groundStations, selectedBand, showStations, loaded]);

  if (!loaded) {
    return (
      <div className="h-[600px] rounded-lg bg-slate-800 flex items-center justify-center">
        <p className="text-slate-400 animate-crawl">Loading map...</p>
      </div>
    );
  }

  return (
    <div>
      {/* Map Controls */}
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="flex gap-1 rounded-lg bg-slate-800 p-1">
          {['all', 'C', 'Ku', 'Ka'].map((band) => (
            <button
              key={band}
              onClick={() => setSelectedBand(band)}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                selectedBand === band
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {band === 'all' ? 'All Bands' : `${band}-band`}
            </button>
          ))}
        </div>

        <button
          onClick={() => setShowStations(!showStations)}
          className={`btn text-xs ${showStations ? 'btn-primary' : 'btn-secondary'}`}
        >
          📍 Ground Stations
        </button>

        {onOptimize && (
          <button onClick={onOptimize} className="btn btn-primary text-xs ml-auto">
            🎯 Run Optimizer
          </button>
        )}
      </div>

      {/* Map Container */}
      <div
        ref={mapRef}
        className="h-[600px] rounded-lg border border-slate-700 overflow-hidden"
        style={{ zIndex: 1 }}
      />

      {/* Legend */}
      {groundStations && groundStations.length > 0 && (
        <div className="mt-4 card">
          <h3 className="text-sm font-medium text-slate-400 mb-2">
            Optimal Ground Stations ({groundStations.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {groundStations.map((gs, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className="w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center text-xs font-bold">
                  {i + 1}
                </span>
                <span className="text-white">{gs.name}</span>
                <span className="text-slate-500">({gs.satellite_count} sats)</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
