'use client';

import { useEffect, useRef } from 'react';

interface FootprintCardProps {
  beamName: string;
  band: string;
  imageUrl: string;       // tile URL pattern or old Supabase thumbnail URL
  imagePath: string | null; // beamId for tile lookups
  bounds: { north: number; south: number; east: number; west: number } | null;
  eirpPeak: number | null;
  satelliteName: string;
}

/**
 * Renders a footprint as a mini Leaflet map with tile overlay.
 * Falls back to a static image if no tile URL pattern is detected.
 */
export default function FootprintCard({
  beamName,
  band,
  imageUrl,
  imagePath,
  bounds,
  eirpPeak,
  satelliteName,
}: FootprintCardProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  const isTileUrl = imageUrl && imageUrl.includes('static.satbeams.com/tiles/');

  useEffect(() => {
    if (!isTileUrl || !mapRef.current) return;

    // Clean up any existing map on this container first
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    // Dynamically import Leaflet
    const initMap = async () => {
      const L = (await import('leaflet')).default;
      // Leaflet CSS is already loaded via <link> in the map page

      const container = mapRef.current;
      if (!container) return;

      // Extra safety: check if container already has a Leaflet map
      if ((container as any)._leaflet_id) {
        return;
      }

      // Default center: use bounds center or (0, 0)
      let center: [number, number] = [20, 0];
      let zoom = 2;

      if (bounds) {
        center = [
          (bounds.north + bounds.south) / 2,
          (bounds.east + bounds.west) / 2,
        ];
        // Auto-zoom based on bounds span
        const latSpan = bounds.north - bounds.south;
        const lonSpan = bounds.east - bounds.west;
        const maxSpan = Math.max(latSpan, lonSpan);
        if (maxSpan > 100) zoom = 1;
        else if (maxSpan > 50) zoom = 2;
        else if (maxSpan > 20) zoom = 3;
        else zoom = 4;
      }

      const map = L.map(container, {
        center,
        zoom,
        zoomControl: false,
        attributionControl: false,
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        touchZoom: false,
      });

      // Base map layer (dark style for consistency)
      L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        { maxZoom: 8, opacity: 0.5, subdomains: 'abcd' }
      ).addTo(map);

      // Footprint tile overlay (SatBeams beam coverage)
      L.tileLayer(imageUrl, {
        maxZoom: 6,
        opacity: 0.85,
        tms: true, // SatBeams tiles use TMS (flipped Y)
      }).addTo(map);

      // If bounds available, fit map to bounds
      if (bounds) {
        map.fitBounds([
          [bounds.south, bounds.west],
          [bounds.north, bounds.east],
        ], { padding: [10, 10] });
      }

      mapInstanceRef.current = map;
    };

    initMap();

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [isTileUrl, imageUrl, bounds]);

  return (
    <div className="border border-slate-700 rounded-lg overflow-hidden">
      <div className="p-3 bg-slate-800/50 flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-white">{beamName || 'Coverage'}</p>
          <p className="text-xs text-slate-400">Band: {band}</p>
        </div>
        {eirpPeak && (
          <span className="text-xs font-mono text-amber-400">
            {eirpPeak.toFixed(1)} dBW
          </span>
        )}
      </div>

      {isTileUrl ? (
        <div
          ref={mapRef}
          className="w-full h-64"
          style={{ background: '#1e293b' }}
        />
      ) : imageUrl ? (
        <img
          src={imageUrl}
          alt={`${satelliteName} ${band} footprint`}
          className="w-full h-auto"
          loading="lazy"
        />
      ) : (
        <div className="w-full h-32 flex items-center justify-center text-slate-500 text-sm">
          No image available
        </div>
      )}
    </div>
  );
}
